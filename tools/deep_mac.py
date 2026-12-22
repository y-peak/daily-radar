"""Read committed public files locally. Forward only public documentation metadata and symbol maps."""
import json
from pathlib import Path
import plistlib
import re
import subprocess
import sys
from urllib.parse import unquote

# Share the collector's origin, symlink and Git-object checks. Never import a checkout.
sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'github-weekly'))
import evidence as ev

SKIP = re.compile(r'(?i)(?:^|/)(?:vendor|dist|build|fixtures|generated|examples|tests?|testdata|node_modules|third_party|scripts|mocks|benchmark|docs|assets)/|secret|password|credential|token|private|api.?key|\.test\.|\.spec\.|_test\.')
DECL = re.compile(r'\b(?:fn|def|func|function|class|struct)\s+([A-Za-z][A-Za-z0-9_]{2,42})\b|\b(?:const|let)\s+([a-zA-Z][a-zA-Z0-9_]{2,42})\s*=\s*(?:async\s+)?\(')
CALL = re.compile(r'\b([a-zA-Z][a-zA-Z0-9_]{4,42})\(')


def symbols(folder, rev):
    files = {}
    for rec in ev.git(folder,'ls-tree','-rz',rev).split(b'\0'):
        if not rec.startswith((b'100644 blob ',b'100755 blob ')):
            continue
        meta,_,raw=rec.partition(b'\t')
        name=raw.decode(errors='replace')
        if SKIP.search(name) or not re.fullmatch(r'[a-zA-Z0-9_/-]{1,120}\.(?:tsx?|js|mjs|py|rs|go|swift|java|cpp|kt)',name):
            continue
        files[name]=meta.split()[-1].decode()
    def score(path):
        signal = re.search(r'(?i)(?:^|/)(?:main|app|index|server|cli|agent|runner|engine|pipeline|router|core|workflow|execute|render|dispatch|register|tools?)\.',path)
        return (not signal, not re.search(r'/(?:core|tools|runtime|services|commands)/',path),path.count('/'),len(path),path)
    selected=[]
    for path in sorted(files,key=score)[:24]:
        lines=ev.read_blob(folder,files[path]).splitlines()
        refs=[]
        for i,line in enumerate(lines):
            match=DECL.search(line[:260])
            if not match or SKIP.search(line[:260]) or line.lstrip().startswith(('#','//','*')):
                continue
            name=match[1] or match[2]
            calls=[]
            for following in lines[i+1:i+26]:
                if DECL.search(following[:260]):
                    break
                if following.lstrip().startswith(('#','//','*')):
                    continue
                for call in CALL.findall(following[:260]):
                    if not SKIP.search(call) and call not in calls and call not in ('print','Error','String','format','debug','append','split','clone','range','unwrap','slice','filter','startsWith','require'):
                        calls.append(call)
            if calls:
                refs.append(dict(line=i+1,name=name,near=calls[:4]))
        if refs:
            selected.append(dict(path=path,symbols=refs[:3]))
        if len(selected)>=6:
            break
    return selected


def collect(snapshot):
    cache=json.loads((ev.ROOT/'.catalog-sources.json').read_text())
    rows={r['url']:r for board in [*snapshot['boards'].values(),snapshot['mcps']] for r in board}
    result={}
    for url,r in rows.items():
        a=snapshot['insights'].get(url,{})
        src=cache.get(url,{})
        doc=src.get('facts','')[:1100] if src.get('ref')==a.get('ref') else ''
        files=[]
        rev=a.get('rev')
        if rev and r.get('repo'):
            entry=ev.inventory(r['repo'])
            if entry and entry[1]==rev:
                folder,_,paths=entry
                path=unquote((a.get('guide') or a.get('ref','')).partition('/blob/'+rev+'/')[2])
                if path in paths:
                    doc=ev.description(ev.read_blob(folder,paths[path]),2000)
                if a['kind'] in ('readme','registry'):
                    files=symbols(folder,rev)
        result[url]=dict(doc=doc,files=files)
    return dict(time=snapshot['time'],rows=result)


def main():
    env=plistlib.loads((Path.home()/'Library/LaunchAgents/com.ypeak.radar.plist').read_bytes())['EnvironmentVariables']
    ssh=['/usr/bin/ssh','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','IdentitiesOnly=yes','-o','ConnectTimeout=10','-i',env['PEAK_SSH_KEY'],env['PEAK_TARGET']]
    if not (ev.ROOT/'Repositories').is_dir():
        raise SystemExit('Archive unavailable')
    snapshot=json.loads(subprocess.check_output(ssh+['cat /root/daily-radar/data/rankings.json'],timeout=40))
    stamp=ev.ROOT/'.deep-read-time'
    if '--scheduled' in sys.argv and stamp.exists() and stamp.read_text()==snapshot['time']:
        return
    payload=collect(snapshot)
    if '--preview' in sys.argv:
        print(json.dumps(payload,ensure_ascii=False))
        return
    command=('systemd-run -q --pipe --wait --collect -p EnvironmentFile=/root/daily-radar/.env '
             '-p WorkingDirectory=/root/daily-radar /root/daily-radar/.venv/bin/python -m radar.deep')
    subprocess.run(ssh+[command],input=json.dumps(payload,ensure_ascii=False).encode(),timeout=2400,check=True)
    stamp.write_text(snapshot['time'])


if __name__=='__main__':
    main()
