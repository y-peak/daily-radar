"""Serialize collectors and switch a verified, same-volume static tree as one unit."""
import ctypes
import fcntl
import os
import shutil
import sys
import tempfile
from contextlib import contextmanager
from functools import wraps
from pathlib import Path
from threading import local

_held = local()


def serialized(fn):
    """run_all calls build_site recursively. Other threads and processes must wait."""
    @wraps(fn)
    def wrapped(cfg, *args, **kwargs):
        path = cfg.public_dir.parent / ('.' + cfg.public_dir.name + '.publish.lock')
        if getattr(_held, 'lock', None) == path:
            return fn(cfg, *args, **kwargs)
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            previous = getattr(_held, 'lock', None)
            _held.lock = path
            try:
                return fn(cfg, *args, **kwargs)
            finally:
                _held.lock = previous
    return wrapped


def exchange(left, right):
    """Never unlink the live directory, including on an unsupported filesystem."""
    libc = ctypes.CDLL(None, use_errno=True)
    a, b = os.fsencode(left), os.fsencode(right)
    if sys.platform == 'darwin':
        result = libc.renamex_np(a, b, 2)  # RENAME_SWAP
    elif sys.platform == 'linux':
        result = libc.renameat2(-100, a, -100, b, 2)  # AT_FDCWD, RENAME_EXCHANGE
    else:
        raise OSError('当前系统不支持目录原子交换')
    if result:
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


@contextmanager
def staging(live, save):
    """Call save after the switch. Roll back on index failure. Keep one recovery copy."""
    if live.is_symlink():
        raise ValueError('发布目标不能是符号链接')
    previous = live.parent / ('.' + live.name + '.radar-previous')
    with tempfile.TemporaryDirectory(dir=live.parent, prefix='.radar-build-') as tmp:
        stage = Path(tmp) / 'site'
        stage.mkdir()
        yield stage
        for name in ('index.html', 'manifest.json', 'static/app.js'):
            if not (stage / name).stat().st_size:
                raise ValueError('站点构建不完整')
        existed = live.is_dir()
        if existed:
            exchange(stage, live)
        else:
            stage.rename(live)
        try:
            save()
        except BaseException:
            if existed:
                exchange(stage, live)
            else:
                live.rename(stage)
            raise
        if existed:
            if previous.is_dir() and not previous.is_symlink():
                previous.rename(Path(tmp) / 'discard')
            stage.rename(previous)
