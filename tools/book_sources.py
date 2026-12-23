"""Mac-only catalog and selected downloads. Remote requests contain Git blob IDs only."""
import base64
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from urllib.parse import quote

WEN = 'zhpelo/wenshuoge'
DAI = 'garychowcmu/daizhigev20'
MAX = 16 * 1024 * 1024
ID = re.compile('[0-9a-f]{40}')


def api(repo, endpoint):
    return json.loads(subprocess.check_output([
        '/usr/bin/curl','-qfsS','--proto','=https','--max-time','65','--retry','1',
        '--max-filesize','34000000','https://api.github.com/repos/'+repo+'/'+endpoint
    ],timeout=145))


def blob(repo, key, size, path=None):
    if repo not in (WEN,DAI) or not ID.fullmatch(key) or not 0 < size <= MAX:
        raise ValueError('目录记录无效')
    # Read the path from the Mac catalog only. HEAD can change, so accept
    # the bytes only if they match the selected Git object, otherwise try by ID.
    if path:
        if path.startswith('/') or '..' in path.split('/') or not path.endswith(('.epub','.txt')):
            raise ValueError('文件路径不符合目录要求')
        url='https://raw.githubusercontent.com/'+repo+'/HEAD/'+quote(path)
        try:
            raw=subprocess.check_output([
                '/usr/bin/curl','-qfsS','--proto','=https','--max-time','45',
                '--max-filesize',str(size),url
            ],timeout=50)
            verify(raw,key,size)
            return raw
        except (subprocess.SubprocessError,ValueError):
            pass
    raw=base64.b64decode(api(repo,'git/blobs/'+key)['content'])
    verify(raw,key,size)
    return raw


def verify(raw,key,size):
    if len(raw)!=size or hashlib.sha1(b'blob %d\0'%size+raw).hexdigest()!=key:
        raise ValueError('文件与目录版本不符')


def index(wen, dai, metadata):
    if wen['truncated'] or dai['truncated']:
        raise ValueError('目录不完整')
    entries={}
    def add(item,repo,title,author,summary):
        if (not title or len(title)>120 or not ID.fullmatch(item['sha'])
                or not 0 < item['size'] <= MAX):
            return
        entries.setdefault(item['sha'],dict(repo=repo,title=title,author=author[:96],
            summary=summary[:110],size=item['size'],path=item['path']))
    files={x['path']:x for x in wen['tree'] if x['type']=='blob'}
    ref=files['文硕阁公版书目录.csv']
    verify(metadata,ref['sha'],ref['size'])
    for row in csv.DictReader(io.StringIO(metadata.decode('utf-8-sig'))):
        title=row['书名']
        item=files.get(f"ebookfiles/{row['编号']}/文硕阁_{title}.epub")
        if item:
            def clean(field):
                value=(row.get(field) or '').strip()
                return '' if value.lower() in ('null','none') else value
            translator=clean('译者')
            author=' · '.join(filter(None,[clean('作者'),translator+' 译' if translator else '']))
            summary=clean('简介')
            if len(summary)>110:
                summary=summary[:109]+'…'
            add(item,WEN,title.strip(),author,summary)
    for item in dai['tree']:
        path=Path(item['path'])
        if item['type']=='blob' and path.suffix=='.txt':
            add(item,DAI,path.stem,'',str(path.parent).replace('/',' · '))
    return entries


def refresh(root,remote,atomic):
    wen=api(WEN,'git/trees/HEAD?recursive=1')
    dai=api(DAI,'git/trees/HEAD?recursive=1')
    item=next(x for x in wen['tree'] if x['path']=='文硕阁公版书目录.csv')
    entries=index(wen,dai,blob(WEN,item['sha'],item['size']))
    install(entries,root,remote,atomic)


def install(entries,root,remote,atomic):
    if not entries:
        raise ValueError('目录为空')
    dest=root/'.sources.json'
    # Keep older pinned objects available for requests made during a catalog update.
    previous=json.loads(dest.read_bytes()) if dest.exists() else {}
    atomic(dest,json.dumps({**previous,**entries},ensure_ascii=False).encode())
    public={}
    for key,row in entries.items():
        wen=row['repo']==WEN
        public[key]=dict(title=row['title'],author=row['author'],summary=row['summary'],
            source='文硕阁' if wen else '殆知阁',format='EPUB' if wen else 'TXT',
            size=row['size'],url='https://github.com/'+row['repo'])
    remote('umask 077; mkdir -p data/reader-private; cd data/reader-private && '
           'cat > sources.new && mv sources.new sources.json',json.dumps(public,ensure_ascii=False).encode())
    print('已同步目录',len(entries))


def acquire(root, key, row, extractor, atomic):
    archive=root/'选书'
    if archive.is_symlink():
        raise ValueError('目录不可用')
    archive.mkdir(exist_ok=True)
    ext='.epub' if row['repo']==WEN else '.txt'
    title=re.sub(r'[^\w ·，。？！、—：]','',row['title'])[:60] or '书籍'
    dest=archive/(title+'-'+key[:12]+ext)
    if dest.is_symlink():
        raise ValueError('文件不可用')
    raw=dest.read_bytes() if dest.exists() else blob(row['repo'],key,row['size'],row['path'])
    verify(raw,key,row['size'])
    with tempfile.TemporaryDirectory(dir=root) as work:
        path=Path(work)/('book'+ext)
        path.write_bytes(raw)
        book=json.loads(subprocess.check_output([sys.executable,str(extractor),'--extract',str(path)],
                        stderr=subprocess.DEVNULL,timeout=75))
    body=''.join(t for _,t in book['parts'])
    if len(body.strip())<100 or '<html' in body[:512].lower() or book['digest']!=hashlib.sha256(raw).hexdigest():
        raise ValueError('正文不足或文件异常')
    book.update(title=row['title'],author=row['author'] or '作者未标注',
                topic='文硕阁' if ext=='.epub' else '殆知阁')
    if not dest.exists():
        atomic(dest,raw)
    cache=root/'.library'
    cache.mkdir(exist_ok=True)
    item=cache/(book['slug']+'.json')
    if not item.exists():
        atomic(item,json.dumps(book,ensure_ascii=False).encode())
    return book['slug']


def process(root,remote,extractor,atomic,publish):
    jobs=json.loads(remote('.venv/bin/python -m radar.library queue'))
    if not jobs:
        return
    entries=json.loads((root/'.sources.json').read_bytes())
    for key in jobs[:4]:
        if not isinstance(key,str) or not ID.fullmatch(key):
            continue
        try:
            slug=acquire(root,key,entries[key],extractor,atomic)
        except subprocess.CalledProcessError as exc:
            status=dict(error=('书源连接或下载失败，请稍后重试。' if exc.cmd[0]=='/usr/bin/curl'
                               else '正文提取失败，请改选其他格式或版本。'))
        except (subprocess.SubprocessError, OSError):
            status=dict(error='Mac 下载或提取失败，请检查网络和外接盘后重试。')
        except (ValueError,KeyError):
            status=dict(error='文件版本或正文校验未通过，请改选其他版本。')
        else:
            publish()
            status=dict(slug=slug)
        remote('.venv/bin/python -m radar.library finish',json.dumps(dict(id=key,**status)).encode())
