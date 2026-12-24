"""Private Mac book vectors. Only reuse the MLX worker, never the memory store."""
import json
import re
import os
from pathlib import Path
import plistlib
import sqlite3
import subprocess
import sys
from contextlib import closing

from books_mac import BASE, ROOT, client

BRAIN = BASE/'01-Workspace/MCP/peak-brain'
STORE = ROOT/'知识库'
EXPORT = """import sqlite3,json,pathlib,re,sys
for p in sorted(pathlib.Path("data/reader-index").glob("*.db")):
    if not re.fullmatch(r'ai-(agent|infra)|pg-[0-9]{5}|local-[0-9a-f]{20}',p.stem): continue
    if not (pathlib.Path('public/reader')/p.stem/'index.html').is_file(): continue
    with sqlite3.connect(p.resolve().as_uri()+'?mode=ro',uri=True) as db:
        sig,title=db.execute('SELECT signature,title FROM edition').fetchone()
        if sys.argv[1]=='list': print(json.dumps([p.stem,sig,title]))
        elif sys.argv[1]==p.stem:
            print(json.dumps([sig,list(db.execute('SELECT rowid,ch,title,anchor,section,text FROM passage ORDER BY rowid'))],ensure_ascii=False))
"""

def environment():
    os.umask(0o077)
    env=plistlib.loads((Path.home()/'Library/LaunchAgents/com.ypeak.radar.plist').read_bytes())['EnvironmentVariables']
    info=plistlib.loads(subprocess.check_output(['/usr/sbin/diskutil','info','-plist',str(BASE)]))
    if not BASE.is_mount() or env['PEAK_VOLUME_ID']!=info.get('VolumeUUID') or STORE.resolve()!=STORE:
        raise SystemExit(76)
    STORE.mkdir(mode=0o700,exist_ok=True)
    return env


def sync(remote,worker,model):
    def fetch(key):
        return remote('.venv/bin/python -B - '+key,EXPORT.encode())
    for line in fetch('list').splitlines():
        slug,sig,title=json.loads(line)
        if not re.fullmatch(r'ai-(agent|infra)|pg-[0-9]{5}|local-[0-9a-f]{20}',slug):
            raise ValueError('unknown book')
        path=STORE/(slug+'.db')
        if path.is_symlink() or path.with_suffix('.partial').is_symlink():
            raise ValueError('unexpected symlink')
        if path.is_file():
            with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
                if db.execute('SELECT signature,model FROM edition').fetchone()==(sig,model):
                    continue
        actual,rows=json.loads(fetch(slug))
        if actual!=sig or not rows:
            continue
        tmp=path.with_suffix('.partial')
        with closing(sqlite3.connect(tmp)) as db:
            db.execute('CREATE TABLE IF NOT EXISTS edition(signature,title,model)')
            if db.execute('SELECT signature,model FROM edition').fetchone()!=(sig,model):
                db.execute('DELETE FROM edition')
                db.execute('INSERT INTO edition VALUES(?,?,?)',(sig,title,model))
                db.execute('DROP TABLE IF EXISTS passage')
                db.execute('CREATE TABLE passage(id INTEGER PRIMARY KEY,ch,title,anchor,section,text,vec)')
                db.commit()
            done={r[0] for r in db.execute('SELECT id FROM passage')}
            todo=sorted((r for r in rows if r[0] not in done),key=lambda r:len(r[-1]))
            for i in range(0,len(todo),16):
                batch=todo[i:i+16]
                vectors=worker.encode([r[4][:60]+'\n'+r[5] for r in batch])
                with db:
                    db.executemany('INSERT INTO passage VALUES(?,?,?,?,?,?,?)',
                                   [(*r,v.tobytes()) for r,v in zip(batch,vectors,strict=True)])
                if i%160==0:
                    print(slug,len(done)+i+len(batch),len(rows),flush=True)
            if db.execute('SELECT count(*) FROM passage WHERE length(vec)=10240').fetchone()[0]!=len(rows):
                raise ValueError('incomplete vectors')
        tmp.replace(path)
        print(slug,'ready',len(rows),flush=True)


def search(question,editions,worker,model):
    import numpy as np
    if not isinstance(question,str) or len(question)>600 or not 1<=len(editions)<=2:
        return {}
    matches={}
    query=None
    for slug,sig in editions.items():
        if not re.fullmatch(r'ai-(agent|infra)|pg-[0-9]{5}|local-[0-9a-f]{20}',slug):
            continue
        path=STORE/(slug+'.db')
        if not path.is_file() or path.is_symlink():
            continue
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
            if db.execute('SELECT signature,model FROM edition').fetchone()!=(sig,model):
                continue
            if query is None:
                query=worker.encode(['Instruct: Retrieve book passages that answer the reader’s question.\nQuery: '+question])[0]
            candidates=[]
            cursor=db.execute('SELECT id,vec FROM passage')
            while batch:=cursor.fetchmany(512):
                matrix=np.frombuffer(b''.join(v for _,v in batch),dtype='<f4').reshape(len(batch),2560)
                scores=matrix@query
                candidates.extend((float(v),row[0]) for v,row in zip(scores,batch))
                candidates=sorted(candidates,reverse=True)[:20]
            matches[slug]=[[i,round(v,5)] for v,i in candidates if v>=.38]
    return matches


def bridge(env,worker,model):
    args=['/usr/bin/ssh','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',
          '-o','IdentitiesOnly=yes','-o','ConnectTimeout=12','-o','ServerAliveInterval=30',
          '-o','ServerAliveCountMax=2','-i',env['PEAK_SSH_KEY'],env['PEAK_TARGET'],
          'cd /root/daily-radar && .venv/bin/python -B -m radar.book_bridge']
    with subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as proc:
        while line:=proc.stdout.readline(16384):
            try:
                question,editions=json.loads(line)
                result=search(question,editions,worker,model)
            except Exception as exc:
                print(type(exc).__name__,file=sys.stderr)
                result={}
            proc.stdin.write(json.dumps(result).encode()+b'\n')
            proc.stdin.flush()


if __name__=='__main__':
    import fcntl
    env=environment()
    sys.path.insert(0,str(BRAIN))
    from bm_entry import worker, MODEL
    if sys.argv[1:]==['--serve']:
        # Warm the isolated local model before taking requests. No book/user text.
        try:
            worker.encode(['检索章节'])
        except Exception as exc:
            print('预热未完成',type(exc).__name__,file=sys.stderr)
        bridge(env,worker,MODEL)
    else:
        with (STORE/'.vectors.lock').open('a') as lock:
            try:
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:
                raise SystemExit(75)
            sync(client(env),worker,MODEL)
