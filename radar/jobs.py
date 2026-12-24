"""Non-sensitive Mac job receipts, written over the existing SSH connection."""
import json
from pathlib import Path
import sys
import time

# maximum normal silence, seconds (including the interval between invocations)
JOBS = {'fetch': 360, 'books': 3900, 'vectors': 2400, 'hints': 3900, 'deep': 4800}
STATES = {'running', 'ok', 'timeout', 'failed', 'volume', 'busy', 'deferred'}


def receipt(folder, job, state):
    from .library import store
    if job not in JOBS or state not in STATES:
        raise ValueError('Invalid job')
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = folder / ('job-' + job)
    prev = json.loads(path.read_text()) if path.exists() else {}
    now = int(time.time())
    store(path, dict(state=state, at=now, success=now if state == 'ok' else prev.get('success')))


def snapshot(folder):
    result = {}
    now = int(time.time())
    for job, interval in JOBS.items():
        path = folder / ('job-' + job)
        record = json.loads(path.read_text()) if path.exists() else {}
        result[job] = dict(record, stale=now - record.get('at', 0) > interval)
    return result


if __name__ == '__main__':
    from .core.config import load
    receipt(load().data_dir / 'reader-private', *sys.argv[1:])
