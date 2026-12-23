"""Read-only WeRead bridge. Keep the key and full shelf on the Mac."""
import argparse
import fcntl
import getpass
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

KEY = Path.home()/'Library/Application Support/PeakRadar/weread.key'
PRIVATE = 'data/reader-private/'
ENDPOINT = 'https://i.weread.qq.com/api/agent/gateway'


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(key, name, **params):
    payload = dict(api_name=name, skill_version='1.0.7', **params)
    req = Request(ENDPOINT, json.dumps(payload).encode(),
                  {'Authorization':'Bearer '+key, 'Content-Type':'application/json'})
    with build_opener(NoRedirect).open(req, timeout=15) as resp:
        result = json.loads(resp.read(16000000))
    if result.get('errcode', 0) not in (0, '0'):
        raise ValueError('微信读书请求失败')
    return result.get('data', result)


def link(value):
    if not isinstance(value, str) or re.search(r'[\\\s\x00-\x1f]', value):
        return None
    try:
        u = urlsplit(value)
    except ValueError:
        return None
    if (u.scheme == 'https' and re.fullmatch(r'([a-z0-9-]+\.)*weread\.qq\.com', u.netloc)
            and not re.search('token|key=|auth|cookie|session|wrk-', value, re.I)):
        return value


def normalize(title):
    return re.sub(r'[\s，,、。·《》：:！!？?]', '', title).casefold()


def match(title, books, call):
    hits = [b for b in books if str(b.get('secret', 0)) == '0'
            and b.get('bookId') and normalize(b.get('title') or '') == normalize(title)]
    if len(hits) != 1:
        return {'message': '多个同名版本，暂未匹配' if hits else '公开书架中未找到同名电子书'}
    book = hits[0]
    out = {}
    try:
        progress = call('/book/getprogress', bookId=book['bookId'])['book']['progress']
        if type(progress) is int and 0 <= progress <= 100:
            out['progress'] = progress
    except (ValueError, OSError, KeyError, TypeError):
        pass
    if link(book.get('readerLink')):
        out['reader'] = book['readerLink']
    elif link(book.get('deepLink')):
        out['detail'] = book['deepLink']
    return out


def sync(remote, key=None, disconnect=False):
    KEY.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with KEY.with_suffix('.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if disconnect:
            KEY.unlink(missing_ok=True)
            remote('rm -f '+PRIVATE+'weread.json')
            return
        connecting = key is not None
        if not connecting:
            if not KEY.exists():
                return
            key = KEY.read_text().strip()
        def call(name, **params):
            return request(key, name, **params)
        titles = json.loads(remote('.venv/bin/python -m radar.library weread'))
        try:
            books = call('/shelf/sync')['books']
            if not isinstance(books, list):
                raise ValueError()
            snapshot = {'items': {t:match(t, books, call) for t in titles}}
        except (ValueError, OSError, KeyError, TypeError):
            if connecting:
                raise
            snapshot = {'error':'同步失败，请检查 Mac 网络和微信读书授权'}
        snapshot['at'] = int(time.time())
        remote('umask 077; cd '+PRIVATE+' && tmp=$(mktemp .wr.XXXXXX) && cat > "$tmp" && mv "$tmp" weread.json',
               json.dumps(snapshot).encode())
        if connecting:
            with tempfile.NamedTemporaryFile('w', dir=KEY.parent, delete=False) as f:
                f.write(key)
            Path(f.name).replace(KEY)
            print('微信读书已连接。请刷新情报台书房查看匹配结果。')


def main():
    from books_mac import client
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--connect', action='store_true')
    group.add_argument('--disconnect', action='store_true')
    args = parser.parse_args()
    os.umask(0o077)
    env = plistlib.loads((Path.home()/'Library/LaunchAgents/com.ypeak.radar.plist').read_bytes())['EnvironmentVariables']
    if args.disconnect:
        sync(client(env), disconnect=True)
        print('已删除本机密钥与服务端进度快照。可在微信读书撤销授权。')
        return
    if not sys.stdin.isatty():
        raise SystemExit('请从 Mac 终端连接。')
    subprocess.run(['/usr/bin/open','https://weread.qq.com/r/weread-skills'], check=True)
    print('仅在本机保存密钥。读取书架，只同步已选书的匹配结果、进度和链接。')
    key = getpass.getpass('粘贴微信读书 API Key 后按回车（输入隐藏） ')
    if not re.fullmatch(r'wrk-[!-~]+',key):
        raise SystemExit('密钥格式无效。')
    sync(client(env), key)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('操作未完成，请检查授权、网络及情报台服务。') from None
