"""Launch from the internal disk, even if opening a book/venv on the Mac stalls."""
import os
from pathlib import Path
import plistlib
import signal
import subprocess
import sys
import time

LIMITS = {'fetch': 900, 'books': 1500, 'deep': 2700, 'vectors': 3600, 'hints': 3600}
HOME = Path.home()


def report(job, state):
    print(time.strftime('%F %T'), job, state, flush=True)
    try:
        config = HOME / 'Library/LaunchAgents/com.ypeak.radar.plist'
        env = plistlib.loads(config.read_bytes())['EnvironmentVariables']
        subprocess.run(['/usr/bin/ssh', '-T', '-oBatchMode=yes', '-oStrictHostKeyChecking=yes',
                        '-oIdentitiesOnly=yes', '-oConnectTimeout=8', '-i', env['PEAK_SSH_KEY'],
                        env['PEAK_TARGET'], 'cd /root/daily-radar && .venv/bin/python -m radar.jobs '+job+' '+state],
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       check=True, timeout=15)
    except (KeyError, OSError, subprocess.SubprocessError):
        print('暂未送达任务状态', flush=True)


def execute(command, limit):
    proc = subprocess.Popen(command, start_new_session=True)
    def stop(*unused):
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        if unused:
            raise SystemExit(1)
    prior = signal.signal(signal.SIGTERM, stop)
    try:
        status = proc.wait(timeout=limit)
        return {0:'ok', 75:'busy', 76:'volume', 77:'deferred'}.get(status, 'failed')
    except subprocess.TimeoutExpired:
        stop()
        proc.wait(timeout=5)
        return 'timeout'
    finally:
        signal.signal(signal.SIGTERM, prior)


def run(job, command):
    if job not in LIMITS and job != 'query':
        raise ValueError('unknown task')
    if job != 'query':
        report(job, 'running')
    try:
        # Separate startup deadline, before Python tries to locate an external venv.
        script = next(p for p in command if p.endswith('.py'))
        probe = [sys.executable, '-I', '-c',
                 'import sys; f=open(sys.argv[1],"rb"); f.read(1)', script]
        state = execute(probe, 25)
        if state != 'ok':
            state = 'volume'
        elif job == 'query':
            os.execv(command[0], command)
        else:
            state = execute(command, LIMITS[job])
    except (OSError, subprocess.SubprocessError):
        state = 'failed'
    if job != 'query':
        report(job, state)
    else:
        print(time.strftime('%F %T'), job, state, flush=True)
    return int(state not in ('ok', 'deferred', 'busy'))


if __name__ == '__main__':
    os.umask(0o077)
    raise SystemExit(run(sys.argv[1], sys.argv[2:]))
