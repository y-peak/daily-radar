"""Install the login agent for the Mac book archive without copying credentials."""
from pathlib import Path
import os
import plistlib
import subprocess
import sys

label='com.ypeak.radar-books'
home=Path.home()
job=home/'Library/LaunchAgents'/(label+'.plist')
scope='gui/'+str(os.getuid())
log=str(home/'Library/Logs/PeakRadarBooks.log')
deps=home/'.local/share/daily-radar/books-deps'
if not (deps/'pypdf').is_dir():
    raise SystemExit('请先安装书籍导入依赖')
args=['/usr/bin/caffeinate','-i',sys.executable,str(Path(__file__).resolve().with_name('books_mac.py')),'--sync']
config=dict(Label=label,ProgramArguments=args,RunAtLoad=True,StartInterval=1800,
            EnvironmentVariables={'PYTHONPATH':str(deps),'PYTHONUTF8':'1','PYTHONUNBUFFERED':'1'},
            StandardOutPath=log,StandardErrorPath=log)
if job.exists():
    subprocess.run(['launchctl','bootout',scope+'/'+label],check=False)
job.write_bytes(plistlib.dumps(config))
subprocess.run(['launchctl','bootstrap',scope,str(job)],check=True)

# Only query the small request queue between regular note/reading sync intervals.
label='com.ypeak.radar-book-fetch'
job=home/'Library/LaunchAgents'/(label+'.plist')
config.update(Label=label,ProgramArguments=args[:-1]+['--fetch'],StartInterval=120)
if job.exists():
    subprocess.run(['launchctl','bootout',scope+'/'+label],check=False)
job.write_bytes(plistlib.dumps(config))
subprocess.run(['launchctl','bootstrap',scope,str(job)],check=True)
