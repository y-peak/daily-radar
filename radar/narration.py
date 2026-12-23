"""Private, on-demand speech. Keep the model outside the web process and the web root."""
import json
from pathlib import Path
import select
import subprocess
import sys
import tempfile
import threading

HOME = Path('/root/radar-tts')
PYTHON = HOME/'env/bin/python'
MODEL = HOME/'vits-melo-tts-zh_en'
_LOCK = threading.Lock()
_worker = None


def register(app, guard):
    from flask import jsonify, request, Response

    @app.post('/api/reading-voice')
    def narrate():
        guard()
        body=request.get_json()
        text=body.get('text') if isinstance(body,dict) else None
        if not isinstance(text,str) or not text.strip() or len(text)>96 or '\0' in text:
            return jsonify(error='请缩短听书段落'),400
        speed=body.get('speed',1.0)
        if type(speed) not in (int,float) or speed not in (0.8,1,1.2,1.5,1.8):
            return jsonify(error='不支持的朗读速度'),400
        if not _LOCK.acquire(timeout=12):
            return jsonify(error='另一段语音正在生成，请稍后重试。'),429
        try:
            audio=synthesize(text,speed)
        except (OSError,TimeoutError,ValueError):
            return jsonify(error='AI 朗读暂时不可用，请稍后重试或选择设备语音。'),503
        finally:
            _LOCK.release()
        return Response(audio,mimetype='audio/wav',headers={'Cache-Control':'private, no-store'})


def synthesize(text,speed=1.0):
    global _worker
    if _worker is None or _worker.poll() is not None:
        _worker=subprocess.Popen([str(PYTHON),'-I',str(Path(__file__).resolve())],
            cwd=MODEL,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
            env={'PATH':'/usr/bin:/bin','PYTHONUTF8':'1','OPENBLAS_NUM_THREADS':'1','OMP_NUM_THREADS':'1'})
    try:
        with tempfile.TemporaryDirectory(dir=HOME) as folder:
            out=Path(folder)/'clip.wav'
            _worker.stdin.write(json.dumps([text,str(out),speed]).encode()+b'\n')
            _worker.stdin.flush()
            if not select.select([_worker.stdout],[],[],40)[0] or _worker.stdout.readline(4)!=b'ok\n':
                raise OSError('voice unavailable')
            if not 44<out.stat().st_size<=6000000:
                raise ValueError('invalid audio length')
            return out.read_bytes()
    except (OSError,ValueError):
        _worker.kill()
        _worker.wait()
        _worker=None
        raise


def serve():
    import wave
    import numpy as np
    import sherpa_onnx as so

    config=so.OfflineTtsConfig(
        model=so.OfflineTtsModelConfig(num_threads=2,vits=so.OfflineTtsVitsModelConfig(
            model='model.onnx',lexicon='lexicon.txt',tokens='tokens.txt',dict_dir='dict')),
        rule_fsts='date.fst,phone.fst,number.fst,new_heteronym.fst',max_num_sentences=1)
    engine=so.OfflineTts(config)
    while select.select([sys.stdin],[],[],180)[0]:
        line=sys.stdin.readline()
        if not line:
            return
        text,path,speed=json.loads(line)
        generated=engine.generate(text,sid=0,speed=speed)
        samples=np.asarray(generated.samples,dtype=np.float32)
        rate=generated.sample_rate
        if rate==44100:
            # Average adjacent samples for a smaller mono speech stream.
            samples=samples[:samples.size//2*2].reshape(-1,2).mean(axis=1)
            rate//=2
        if not samples.size or not np.isfinite(samples).all() or not np.any(samples):
            raise ValueError('no speech')
        samples=samples*min(3.0,0.89/float(np.max(np.abs(samples))))
        with wave.open(path,'wb') as audio:
            audio.setparams((1,2,rate,0,'NONE','NONE'))
            audio.writeframes((np.clip(samples,-1,1)*32767).astype('<i2').tobytes())
        print('ok',flush=True)


if __name__=='__main__':
    serve()
