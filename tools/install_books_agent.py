"""Install the login agent for the Mac book archive without copying credentials."""
from pathlib import Path
import sys
from agent_guard import guarded, install

label='com.ypeak.radar-books'
home=Path.home()
job=home/'Library/LaunchAgents'/(label+'.plist')
log=str(home/'Library/Logs/PeakRadarBooks.log')
deps=home/'.local/share/daily-radar/books-deps'
if not (deps/'pypdf').is_dir():
    raise SystemExit('请先安装书籍导入依赖')
args=['/usr/bin/caffeinate','-i',sys.executable,str(Path(__file__).resolve().with_name('books_mac.py')),'--sync']
config=dict(Label=label,ProgramArguments=guarded("books",args),RunAtLoad=True,StartInterval=1800,
            EnvironmentVariables={'PYTHONPATH':str(deps),'PYTHONUTF8':'1','PYTHONUNBUFFERED':'1'},
            StandardOutPath=log,StandardErrorPath=log)
install(job,config)

# Only query the small request queue between regular note/reading sync intervals.
label='com.ypeak.radar-book-fetch'
job=home/'Library/LaunchAgents'/(label+'.plist')
config.update(Label=label,ProgramArguments=guarded('fetch',args[:-1]+['--fetch']),StartInterval=120)
install(job,config)
