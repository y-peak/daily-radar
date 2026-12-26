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


def _writer_lock(live):
    return live.parent / ('.' + live.name + '.publish.lock')


def writer_active(live):
    """A CLI collector is invisible to the web process's in-memory busy flag."""
    path = _writer_lock(live)
    if getattr(_held, 'lock', None) == path:
        return True
    if not path.exists():
        return False
    with path.open('rb') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except BlockingIOError:
            return True
    return False


@contextmanager
def stable_release(live, *, switching=False):
    """Only block readers during exchange / rollback, never during collection."""
    path = live.parent / ('.' + live.name + '.switch.lock')
    with path.open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX if switching else fcntl.LOCK_SH)
        yield


def serialized(fn):
    """run_all calls build_site recursively. Other threads and processes must wait."""
    @wraps(fn)
    def wrapped(cfg, *args, **kwargs):
        path = _writer_lock(cfg.public_dir)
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
        with stable_release(live, switching=True):
            if not live.is_dir():
                stage.rename(live)
                try:
                    save()
                except BaseException:
                    live.rename(stage)
                    raise
                return

            # Put the candidate in the recovery slot first. Exchange leaves the
            # old site there, so no fallible rename is needed after saving the index.
            discard = Path(tmp) / 'discard'
            if previous.is_symlink():
                raise ValueError('回退目录不能是符号链接')
            if previous.is_dir():
                previous.rename(discard)
            switched = False
            try:
                stage.rename(previous)
                exchange(previous, live)
                switched = True
                try:
                    save()
                except BaseException:
                    exchange(previous, live)
                    switched = False
                    raise
            except BaseException:
                if switched:
                    # Even rollback failed. The recovery slot still contains
                    # the last good version and must not be cleaned up.
                    raise
                if previous.is_dir():
                    previous.rename(stage)
                if discard.exists():
                    discard.rename(previous)
                raise
