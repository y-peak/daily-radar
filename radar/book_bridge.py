"""Local-only socket to a Mac-initiated SSH stdio channel. No network listener."""
import fcntl
import json
import os
from pathlib import Path
import select
import socket
import sys

SOCKET=Path('data/reader-index/query.sock')


def query(question, editions):
    try:
        with socket.socket(socket.AF_UNIX) as sock:
            sock.settimeout(6)  # the local embedding worker may need a cold start
            sock.connect(str(SOCKET))
            sock.sendall(json.dumps([question[:600],editions]).encode()+b'\n')
            with sock.makefile('rb') as f:
                data=json.loads(f.readline(16384))
            return {slug:{int(i):float(v) for i,v in data.get(slug,[])
                          if type(i) is int and type(v) in (float,int) and 0<=v<=1}
                    for slug in editions if slug in data}
    except (OSError,TypeError,ValueError,AttributeError):
        return {}


def serve():
    os.umask(0o077)
    with SOCKET.with_suffix('.lock').open('a') as lock, socket.socket(socket.AF_UNIX) as server:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        SOCKET.unlink(missing_ok=True)
        server.bind(str(SOCKET))
        server.listen(3)
        try:
            while True:
                os.utime(SOCKET,follow_symlinks=False)
                ready=select.select([server,sys.stdin.buffer],[],[],60)[0]
                if sys.stdin.buffer in ready:
                    return
                if server not in ready:
                    continue
                conn,_=server.accept()
                with conn:
                    conn.settimeout(2)
                    try:
                        with conn.makefile('rb') as f:
                            line=f.readline(16384)
                        if not line.endswith(b'\n'):
                            continue
                        sys.stdout.buffer.write(line)
                        sys.stdout.buffer.flush()
                        if not select.select([sys.stdin.buffer],[],[],15)[0]:
                            return
                        reply=sys.stdin.buffer.readline(16384)
                        if not reply.endswith(b'\n'):
                            return
                        conn.sendall(reply)
                    except OSError:
                        continue
        finally:
            SOCKET.unlink(missing_ok=True)


if __name__=='__main__':
    serve()
