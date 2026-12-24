"""Use Peak Remote's loopback-only transcription service. No audio archive."""
from http.client import HTTPConnection, HTTPException
import json
from pathlib import Path
import secrets
import socket
from threading import BoundedSemaphore

from flask import abort, jsonify, request

LIMIT = 512000
_busy = BoundedSemaphore(1)


def transcribe(audio):
    secret = Path('/opt/peak-voice/token').read_text().strip()
    if not secret:
        raise ConnectionError()
    boundary = secrets.token_hex(24)
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="reader.m4a"\r\n'
            'Content-Type: audio/mp4\r\n\r\n').encode() + audio + f'\r\n--{boundary}--\r\n'.encode()
    conn = HTTPConnection('127.0.0.1', 18752, timeout=90)
    try:
        conn.request('POST','/v1/audio/transcriptions',body,headers={
            'Authorization':'Bearer '+secret,
            'Content-Type':'multipart/form-data; boundary='+boundary})
        result = conn.getresponse()
        if result.status == 422:
            raise ValueError()
        if result.status != 200:
            raise ConnectionError()
        data = json.loads(result.read(128000))
        if data.get('model') != 'qwen3-asr-1.7b' or not isinstance(data.get('text'),str):
            raise ConnectionError()
        return data['text'].strip()
    finally:
        conn.close()


def register(app,token):
    @app.post('/api/reader-transcribe')
    def reading_voice():
        if not token or request.headers.get('X-Reading')!='1':
            abort(403)
        if request.mimetype!='audio/mp4':
            abort(415)
        if not request.content_length or request.content_length>LIMIT:
            abort(413)
        audio=request.get_data(cache=False)
        if audio[4:8]!=b'ftyp':
            abort(422)
        if not _busy.acquire(blocking=False):
            abort(429)
        try:
            text=transcribe(audio)
        except ValueError:
            abort(422)
        except socket.timeout:
            abort(504)
        except (OSError,HTTPException,AttributeError):
            abort(503)
        finally:
            _busy.release()
        response=jsonify(text=text)
        response.headers['Cache-Control']='no-store'
        return response
