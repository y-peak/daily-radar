"""Build a private update with the existing signer. Never generate replacement keys."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
TOOLS = Path('/Volumes/Mac数据盘/01-Workspace/AndroidTools')
JAVA = TOOLS/'jdk/Contents/Home'
BT = TOOLS/'sdk/build-tools/35.0.0'
JAR = TOOLS/'sdk/platforms/android-36/android.jar'
KEY = TOOLS/'signing/daily-radar/radar-apk.jks'
PASS = Path.home()/'Library/Application Support/PeakRadar/signing/radar-apk.jks.pass'


def run(*args):
    # Compiler diagnostics can include generated source lines. Keep them private.
    p = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True)
    if p.returncode:
        raise SystemExit(f'{Path(args[0]).name} failed ({p.returncode})')
    return p.stdout


def inspect(apk):
    raw = run(BT/'apksigner','verify','--print-certs',apk).decode()
    certs = re.findall(r'Signer #\d+ certificate SHA-256 digest: ([a-f0-9]+)',raw)
    info = run(BT/'aapt2','dump','badging',apk).decode()
    match = re.match(r"package: name='com\.ypeak\.radar' versionCode='(\d+)' versionName='([^']+)'",info)
    if not match or len(certs)!=1:
        raise SystemExit('Unexpected app ID or signer')
    return certs[0],int(match[1]),match[2]


def build(tmp, version, code, previous):
    signer, old_code, _ = inspect(previous)
    cert = run(JAVA/'bin/keytool','-exportcert','-alias','radar','-keystore',KEY,'-storepass:file',PASS)
    if hashlib.sha256(cert).hexdigest()!=signer or code<=old_code:
        raise SystemExit('Signer mismatch or version code did not increase')
    token = sys.stdin.buffer.read(1024).strip()
    if not re.fullmatch(rb'[a-zA-Z0-9_.~-]{8,512}',token):
        raise SystemExit('Missing or unexpected token format')
    for d in ['gen','classes','dex']:
        (tmp/d).mkdir()
    src = HERE/'java/com/ypeak/radar'
    template = (src/'AppConfig.java.in').read_text()
    config = template.replace('__RADAR_TOKEN__',token.decode()).replace(
        '__RADAR_VERSION_NAME__',version).replace('__RADAR_VERSION_CODE__',str(code))
    (tmp/'AppConfig.java').write_text(config)
    run(BT/'aapt2','compile','--dir',HERE/'res','-o',tmp/'res.zip')
    run(BT/'aapt2','link','-o',tmp/'base.apk','--manifest',HERE/'AndroidManifest.xml',
        '-I',JAR,'--version-code',str(code),'--version-name',version,
        '--java',tmp/'gen',tmp/'res.zip')
    run(JAVA/'bin/javac','-source','8','-target','8','-encoding','UTF-8',
        '-bootclasspath',JAR,'-d',tmp/'classes',tmp/'AppConfig.java',
        *src.glob('*.java'),*(tmp/'gen').rglob('*.java'))
    run(BT/'d8','--lib',JAR,'--min-api','24','--output',tmp/'dex',*(tmp/'classes').rglob('*.class'))
    dex = (tmp/'dex/classes.dex').read_bytes()
    if token not in dex or b'__RADAR_' in dex or any(
            b'Lcom/ypeak/radar/'+p.stem.encode()+b';' not in dex for p in src.glob('*.java')):
        raise SystemExit('Unexpected classes or missing configuration')
    with ZipFile(tmp/'base.apk','a') as package:
        package.writestr('classes.dex',dex,compress_type=ZIP_DEFLATED)
    run(BT/'zipalign','-f','-p','4',tmp/'base.apk',tmp/'aligned.apk')
    signed = tmp/f'radar-{version}.apk'
    run(BT/'apksigner','sign','--ks',KEY,'--ks-key-alias','radar','--ks-pass','file:'+str(PASS),
        '--v1-signing-enabled','true','--v2-signing-enabled','true',
        '--v3-signing-enabled','true','--out',signed,tmp/'aligned.apk')
    run(BT/'zipalign','-c','4',signed)
    if inspect(signed)!=(signer,code,version):
        raise SystemExit('Final APK verification failed')
    return signed


def main():
    os.umask(0o077)
    os.environ['JAVA_HOME']=str(JAVA)
    parser = argparse.ArgumentParser()
    parser.add_argument('--previous',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--name',required=True)
    parser.add_argument('--code',type=int,required=True)
    parser.add_argument('--notes',required=True)
    args=parser.parse_args()
    if sys.stdin.isatty() or not re.fullmatch(r'\d+(\.\d+){1,2}',args.name):
        parser.error('Read token from pipe and specify numeric version name')
    if HERE.parents[1] in (args.out.resolve(),*args.out.resolve().parents):
        parser.error('Output must be outside the repository')
    with TemporaryDirectory() as tmp:
        signed=build(Path(tmp),args.name,args.code,args.previous)
        meta=dict(versionCode=args.code,versionName=args.name,size=signed.stat().st_size,
                  sha256=hashlib.sha256(signed.read_bytes()).hexdigest(),
                  built=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),notes=args.notes)
        args.out.mkdir(mode=0o700,parents=True,exist_ok=False)
        target=args.out/signed.name
        shutil.copyfile(signed,target)
        target.with_suffix('.json').write_text(json.dumps(meta,ensure_ascii=False))
    print(f'Verified {signed.name}, code {args.code}, {meta["size"]} bytes')


if __name__=='__main__':
    main()
