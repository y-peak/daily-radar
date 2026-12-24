"""Install the supervisor on the built-in volume. Keep user-specific argv out of Git."""
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import time


def guarded(name, args):
    base = Path.home()/'.local/share/daily-radar'
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    script = base/'mac_job.py'
    tmp = script.with_suffix('.tmp')
    tmp.write_bytes(Path(__file__).with_name('mac_job.py').read_bytes())
    tmp.chmod(0o600)
    tmp.replace(script)
    if len(args) > 4 and args[3] == str(script):
        args = args[5:]
    return [sys.executable, '-I', '-B', str(script), name, *args]


def install(job, cfg):
    """bootout can return before launchd releases the label, especially with KeepAlive."""
    label = cfg['Label']
    scope = 'gui/'+str(os.getuid())
    temp = job.with_suffix('.installing')
    temp.write_bytes(plistlib.dumps(cfg))
    temp.chmod(0o600)
    if job.exists():
        subprocess.run(['launchctl','bootout',scope+'/'+label],check=False,
                       stderr=subprocess.DEVNULL)
    temp.replace(job)
    for delay in (0.2, 0.5, 1, 2, 4):
        time.sleep(delay)
        result = subprocess.run(['launchctl','bootstrap',scope,str(job)],
                                stderr=subprocess.PIPE)
        if result.returncode == 0:
            return
    result.check_returncode()


if __name__ == '__main__':
    for suffix in sys.argv[1:]:
        if suffix not in ('book-fetch','books','deep','book-query','book-hints','book-vectors'):
            raise SystemExit('unknown job')
        os.umask(0o077)
        label='com.ypeak.radar-'+suffix
        file=Path.home()/'Library/LaunchAgents'/(label+'.plist')
        cfg=plistlib.loads(file.read_bytes())
        cfg['ProgramArguments']=guarded(suffix.split('-')[-1],cfg['ProgramArguments'])
        install(file,cfg)
