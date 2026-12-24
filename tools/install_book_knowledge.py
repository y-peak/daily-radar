"""Mac login jobs for book retrieval. Use the existing Peak Brain environments."""
from pathlib import Path
import sys
from agent_guard import guarded, install

from books_mac import BASE

runtime=BASE/'01-Workspace/MCP/peak-brain/.runtime'
home=Path.home()
jobs=[('query','env','book_vectors.py',['--serve'],None),
      ('vectors','env','book_vectors.py',[],900),
      ('hints','summary','book_cards.py',[],1800)]
for name,venv,script,args,interval in jobs:
    if sys.argv[1:] and name not in sys.argv[1:]:
        continue
    exe=runtime/venv/'bin/python'
    if not exe.is_file():
        raise SystemExit('缺少 Peak Brain 运行环境')
    label='com.ypeak.radar-book-'+name
    job=home/'Library/LaunchAgents'/(label+'.plist')
    log=str(home/'Library/Logs'/('PeakRadarBook-'+name+'.log'))
    config=dict(Label=label,RunAtLoad=True,ThrottleInterval=60,
                ProgramArguments=guarded(name,[str(exe),'-B',str(Path(__file__).resolve().with_name(script)),*args]),
                EnvironmentVariables={'HF_HUB_OFFLINE':'1','PYTHONUNBUFFERED':'1','PYTHONUTF8':'1'},
                StandardOutPath=log,StandardErrorPath=log)
    if interval:
        config['StartInterval']=interval
    else:
        config['KeepAlive']=True
    install(job,config)
