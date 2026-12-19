"""Read-only portal endpoints, protected by the existing site-wide auth guard."""
import json
import re
import time
from functools import lru_cache
from urllib.request import Request, urlopen
from flask import abort, jsonify, send_from_directory

@lru_cache(maxsize=128)
def nav_history(code, period):
    url='https://api.fund.eastmoney.com/f10/lsjz?fundCode='+code+'&pageIndex=1&pageSize=32'
    req=Request(url,headers={'Referer':'https://fundf10.eastmoney.com/','User-Agent':'Mozilla/5.0'})
    with urlopen(req, timeout=6) as stream:
        rows=json.loads(stream.read(200000))['Data']['LSJZList']
    return [{'date':r['FSRQ'],'nav':r['DWJZ'],'change':r['JZZZL']} for r in rows if r.get('DWJZ')]

def register(app,cfg):
    def latest(mod):
        for path in sorted((cfg.data_dir/mod).glob('????-??-??.json'),reverse=True):
            try:
                return path.stem,json.loads(path.read_text(encoding='utf-8'))
            except (ValueError,OSError):
                continue
        return '',{}

    @app.get('/api/desk')
    def desk():
        stamp,news=latest('news')
        day,git=latest('github_trending')
        return jsonify(news_date=stamp,digest=news.get('digest',''),day=day,
                       repos=[{k:r.get(k) for k in ('full_name','ai_tagline','ai_detail','ai_usage','what')} for r in git.get('repos',[])])

    @app.get('/api/rankings')
    def ranks():
        return send_from_directory(cfg.data_dir,'rankings.json',max_age=0)

    @app.get('/api/funds/<code>')
    def funds(code):
        if not re.fullmatch('[0-9]{6}',code):abort(400)
        try:
            return jsonify(rows=nav_history(code,int(time.time()/1800)))
        except (OSError,ValueError,KeyError,TypeError,AttributeError):
            return jsonify(error='净值源暂时不可用'),502
