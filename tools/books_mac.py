"""Mac book archive. Only documents placed directly in 导入 are sent as plain text."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import plistlib
import posixpath
import re
import subprocess
import sys
import tempfile
from urllib.parse import unquote
import xml.etree.ElementTree as ET
from zipfile import ZipFile

BASE = Path('/Volumes/Mac数据盘')
ROOT = BASE/'01-Workspace/Books'
CLASSICS = [
    (24226,'史记','司马迁','历史与社会',None,None),
    (23839,'论语','孔子弟子及再传弟子编','哲学与思想',20,'dd2385d1e6bc3a5cde6d4d5efdf16d1bab0bff40a0209a7dc9c4909b80bf3035'),
    (27166,'呐喊','鲁迅','文学与叙事',15,'ddf28d52eff750e9b62b53e065a16d666d27f7d468fd038a44bc887c4a429732'),
    (23864,'孙子兵法','孙武','历史与社会',13,'fbfbee5146906887455cd795ebda09c8629b23ddd08a5536762521685c39cb51'),
]
MAX = 32*1024*1024


def atomic(dest, data):
    with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as out:
        out.write(data)
    Path(out.name).replace(dest)


def classic(source, edition):
    num,title,author,topic,count,digest = edition
    if num==24226:
        text=source.decode('utf-8-sig').replace('\r','')
        if '史記' not in text[:2500] or '*** START' not in text or '*** END' not in text:
            raise ValueError('来源未匹配')
        content=text.split('*** START',1)[1].split('***',1)[1].split('*** END',1)[0].strip()
        if not 10000<len(content)<4000000:
            raise ValueError('篇幅异常')
        parts=[]
        while content:
            split=content.rfind('。',7000,12000)+1 or 12000
            parts.append([f'第 {len(parts)+1} 节',content[:split]])
            content=content[split:].strip()
        return dict(slug='pg-24226',title=title,author=author,topic=topic,
                    source='https://www.gutenberg.org/ebooks/24226',
                    digest=hashlib.sha256(source).hexdigest(),parts=parts)
    if hashlib.sha256(source).hexdigest()!=digest:
        raise ValueError('来源版本变化，待核验')
    raw = source.decode().replace('\r','').split('*** START')[1].split('***',1)[1].split('*** END')[0]
    regex = r'^[一-龥]{2,3}第[一二三四五六七八九十]+$'
    if num==27166:
        regex = r'^ ?(《吶喊》自序|一件小事|狂人日記|鴨的喜劇|端午節|故鄉|孔乙己|藥|阿Q正傳|兔和貓|社戲|風波|頭發的故事|明天|白光)$'
    matches=list(re.finditer(regex,raw,re.M))
    if len(matches)!=count:
        raise ValueError('章节数量不符')
    parts=[]
    for i,m in enumerate(matches):
        end=matches[i+1].start() if i+1<len(matches) else len(raw)
        body=raw[m.end():end].strip().removeprefix(m[0].strip()).strip()
        body=re.sub(r'(?<=\S)\n(?=\S)', '', body)
        parts.append([m[0].strip(), body])
    return dict(slug='pg-'+str(num),title=title,author=author,topic=topic,
                source=f'https://www.gutenberg.org/ebooks/{num}',digest=digest,parts=parts)


def epub(path):
    # Never unpack, follow external links or execute embedded content.
    with ZipFile(path) as z:
        if len(z.infolist())>4000 or sum(x.file_size for x in z.infolist())>MAX or 'META-INF/encryption.xml' in z.namelist():
            raise ValueError('加密或超出限制')
        def xml(name):
            b=z.read(name)
            if b'<!ENTITY' in b.upper():
                raise ValueError('不支持自定义实体')
            return ET.fromstring(b)
        opf=xml('META-INF/container.xml').find('.//{*}rootfile').get('full-path')
        pkg=xml(opf)
        files={n.get('id'):n.get('href') for n in pkg.findall('.//{*}item')}
        for node in pkg.findall('.//{*}itemref'):
            href=unquote(files[node.get('idref')].split('#')[0])
            doc=xml(posixpath.normpath(posixpath.join(posixpath.dirname(opf),href)))
            body=doc.find('.//{*}body')
            if body is None:
                continue
            for p in list(body.iter()):
                for child in list(p):
                    if child.tag.split('}')[-1] in ('script','style','svg','iframe','object'):
                        p.remove(child)
                if p.tag.split('}')[-1] in ('p','li','br','div','h1','h2','h3'):
                    p.tail='\n'+(p.tail or '')
            heading=next((''.join(p.itertext()).strip() for p in body.iter()
                          if p.tag.split('}')[-1] in ('h1','h2','h3')), '')
            yield heading,''.join(body.itertext())


def extract(path):
    ext=path.suffix.lower()
    if ext=='.epub':
        yield from epub(path)
    elif ext=='.pdf':
        from pypdf import PdfReader
        pdf=PdfReader(path)
        if pdf.is_encrypted or len(pdf.pages)>1500:
            raise ValueError('加密或页数过多')
        for i,page in enumerate(pdf.pages,1):
            yield f'第 {i} 页',page.extract_text()
    else:
        text=path.read_text(encoding='utf-8-sig')
        for section in re.split(r'(?m)(?=^#{1,3} |^第[一二三四五六七八九十百千零〇0-9]+[章回卷])',text):
            yield section.split('\n')[0].strip('# ') if len(section.split('\n')[0])<60 else '',section


def imported(path):
    if path.is_symlink() or path.stat().st_size>MAX:
        raise ValueError('文件不受支持')
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    parts=[]
    for heading,text in extract(path):
        text=text.replace('\0','').strip()
        while text:
            n=12000 if len(text)>12000 else len(text)
            if len(text)>n:
                n=max(text.rfind('\n',6000,n),text.rfind('。',6000,n))+1 or n
            parts.append([re.sub(r'[^\w ·，。？！、—：]','',heading)[:60] or f'第 {len(parts)+1} 节',text[:n]])
            text=text[n:].strip()
    if not parts or len(parts)>1500 or sum(len(v) for _,v in parts)>4000000:
        raise ValueError('无法提取文字或篇幅超限')
    return dict(slug='local-'+digest[:20],title=re.sub(r'[^\w ·，。？！、—：]','',path.stem)[:80] or '自带书籍',
                author='个人导入',topic=path.suffix.upper()[1:],source='',digest=digest,parts=parts)


def prepare(root, dest, chosen=(), imports=True):
    for folder in '导入 阅读笔记 哲学与思想 经济与商业 产品与设计 心理学 历史与社会 科技与工程 文学与叙事 艺术与审美 表达与成长'.split():
        if (root/folder).is_symlink():
            raise ValueError('目录不能为链接')
        (root/folder).mkdir(exist_ok=True)
    dest.mkdir(exist_ok=True)
    for edition in CLASSICS:
        num,title,_,topic,*_=edition
        if 'pg-'+str(num) not in chosen:
            continue
        path=root/topic/(title+'.txt')
        if path.is_symlink():
            raise ValueError('书籍不能为链接')
        saved=root/'.previous'/path.name
        original=path if path.exists() else saved
        if saved.parent.is_symlink() or saved.is_symlink():
            raise ValueError('缓存不能为链接')
        raw=original.read_bytes() if original.exists() else subprocess.check_output(
            ['/usr/bin/curl','-qfsSL','--proto','=https','--max-time','45','--max-filesize','12000000' if num==24226 else '2000000',
             f'https://www.gutenberg.org/cache/epub/{num}/pg{num}.txt'])
        book=classic(raw,edition)
        if not path.exists():
            atomic(path,raw)
        atomic(dest/(book['slug']+'.json'),json.dumps(book,ensure_ascii=False).encode())
    if not imports:
        return
    for path in (root/'导入').iterdir():
        if path.is_symlink() or not path.is_file() or path.name.startswith('.') or path.suffix.lower() not in {'.txt','.md','.pdf','.epub'}:
            continue
        if path.stat().st_size>MAX:
            print('跳过超过 32 MB 的导入文件',flush=True)
            continue
        slug='local-'+hashlib.sha256(path.read_bytes()).hexdigest()[:20]
        if (dest/(slug+'.json')).is_file():
            continue
        try:
            blob=subprocess.check_output([sys.executable,__file__,'--extract',str(path)],timeout=75)
            if json.loads(blob)['slug']==slug:
                atomic(dest/(slug+'.json'),blob)
        except subprocess.SubprocessError:
            print('导入失败，请检查格式、文字层、加密或大小',flush=True)


REBUILD = """
set -euo pipefail
umask 077
base=$PWD
stage=$(mktemp -d .reader-build.XXXXXXXX)
trap 'rm -rf -- "$stage"' EXIT
cp -a radar config.json data "$stage/"
(
    cd "$stage"
    "$base/.venv/bin/python" -m radar run reader
    test -s public/reader/ai-agent/ch02.html
    for book in data/library/*.json; do
        name=$(basename "$book" .json)
        test -s "public/reader/$name/index.html"
        test -s "public/reader/$name/part-001.html"
    done
)
day=$(date +%F)
for file in "$day.json" "$day.md" "raw/$day.json"; do
    mv "$stage/data/reader/$file" "data/reader/$file"
done
for dir in "$stage"/public/reader/local-*/ "$stage"/public/reader/pg-*/; do
    test -d "$dir" || continue
    name=$(basename "$dir")
    if ! test -d "public/reader/$name"; then mv "$dir" "public/reader/$name"; fi
done
mv "$stage/public/reader/$day.html" "public/reader/$day.html"
mv "$stage/public/reader/index.html" public/reader/index.html
mv "$stage/data/index.json" data/index.json
"""


def client(env):
    ssh=['/usr/bin/ssh','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',
         '-o','IdentitiesOnly=yes','-o','ConnectTimeout=12','-i',env['PEAK_SSH_KEY'],env['PEAK_TARGET']]
    def remote(cmd,blob=b''):
        return subprocess.check_output(ssh+['cd /root/daily-radar && '+cmd],input=blob,timeout=300)
    return remote


def publish(cache, remote, chosen=()):
    published=cache/'.published'
    prev=set(published.read_text().splitlines()) if published.is_file() else set()
    fresh={p.stem for p in cache.glob('*.json') if not p.is_symlink() and (p.stem in chosen or re.fullmatch('local-[0-9a-f]{20}',p.stem))}-prev
    for slug in sorted(fresh):
        remote('.venv/bin/python -m radar.library '+slug,(cache/(slug+'.json')).read_bytes())
    if fresh:
        # The first installation can have already published the staged books.
        check=' && '.join('grep -q "/reader/'+s+'/" public/reader/index.html' for s in fresh)
        # Never let a new book rebuild the live public tree in place.
        remote('('+check+' || bash -se) && '+check,REBUILD.encode())
        atomic(published,'\n'.join(sorted(prev|fresh)).encode())
    return fresh


def sync(cache, env, chosen=()):
    remote=client(env)
    fresh=publish(cache,remote,chosen)
    notes=json.loads(remote('.venv/bin/python -m radar.library notes'))
    out=ROOT/'阅读笔记'
    for slug,doc in notes.items():
        if not re.fullmatch('ai-(agent|infra)|pg-[0-9]{5}|local-[0-9a-f]{20}',slug):
            continue
        data=doc['data']
        record=data.get('reading') or {}
        lines=[str(record.get('title') or slug),'最近阅读  '+str(record.get('lastTitle',''))]
        for ch,entry in sorted(data.get('notes',{}).items()):
            if entry:
                lines.extend(['',str(ch),str(entry)])
        for ch,items in sorted(data.get('lines',{}).items()):
            if items:
                lines.extend(['',str(ch)+' · 划线',*map(str,items)])
        atomic(out/(slug+'.txt'),'\n'.join(lines).encode())
        atomic(out/(slug+'.json'),json.dumps(doc,ensure_ascii=False).encode())
    print('新增书籍',len(fresh),'同步笔记',len(notes),flush=True)


def main():
    os.umask(0o077)
    ap=argparse.ArgumentParser()
    ap.add_argument('--extract',type=Path)
    ap.add_argument('--sync',action='store_true')
    ap.add_argument('--catalog',action='store_true')
    ap.add_argument('--fetch',action='store_true')
    args=ap.parse_args()
    if args.extract:
        import resource
        resource.setrlimit(resource.RLIMIT_CPU,(55,60))
        if sys.platform != "darwin":
            resource.setrlimit(resource.RLIMIT_DATA,(768*1024**2,768*1024**2))
        print(json.dumps(imported(args.extract),ensure_ascii=False))
        return
    env=plistlib.loads((Path.home()/'Library/LaunchAgents/com.ypeak.radar.plist').read_bytes())['EnvironmentVariables']
    info=plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil','info','-plist',str(BASE)]))
    if (not BASE.is_mount() or env['PEAK_VOLUME_ID']!=info.get('VolumeUUID')
            or ROOT.resolve()!=ROOT or (ROOT/'.library').is_symlink()):
        raise SystemExit('等待指定外接盘')
    ROOT.mkdir(exist_ok=True)
    cache=ROOT/'.library'
    with (ROOT/'.books.lock').open('a') as lock:
        try:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            if args.fetch:
                return  # Next poll will pick up the queue.
            raise
        if args.catalog or args.fetch:
            import book_sources
            remote=client(env)
            if args.catalog:
                book_sources.refresh(ROOT,remote,atomic)
            if args.fetch:
                book_sources.process(ROOT,remote,Path(__file__),atomic,lambda:publish(cache,remote))
            return
        chosen=[]
        if args.sync:
            chosen=json.loads(client(env)('.venv/bin/python -m radar.library picks'))
            if not isinstance(chosen,list) or not set(chosen)<={'pg-'+str(e[0]) for e in CLASSICS}:
                raise ValueError('Invalid requests')
        pending=[]
        for slug in chosen:
            try:
                prepare(ROOT,cache,[slug],imports=False)
            except (ValueError,IndexError,subprocess.SubprocessError,OSError) as exc:
                reason=('书源连接或下载失败，Mac 将在下次同步时重试。' if isinstance(exc,subprocess.SubprocessError)
                        else '书籍内容校验或保存失败，请检查版本和磁盘。')
                client(env)('cat > data/reader-private/'+slug+'.failed', json.dumps(reason).encode())
                pending.append(slug)
        prepare(ROOT,cache)
        chosen=[slug for slug in chosen if slug not in pending]
        if args.sync:
            sync(cache,env,chosen)
            import weread_mac
            if weread_mac.KEY.exists():
                weread_mac.sync(client(env))


if __name__=='__main__':
    main()
