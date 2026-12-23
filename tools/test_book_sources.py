import base64
import hashlib
import subprocess
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from radar.web import create_app
from radar.library import finish_order
from tools import book_sources, books_mac


class SourceTest(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.folder=self.root/'data/reader-private'
        self.folder.mkdir(parents=True)
        self.key='f'*40
        self.row=dict(title='庄子',author='庄周',source='文硕阁',format='EPUB')
        (self.folder/'sources.json').write_text(json.dumps({self.key:self.row}))
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            self.app=create_app(self.root)
        self.c=self.app.test_client()
        self.headers={'X-Radar-Token':'fixture','X-Reading':'1'}

    def test_search_only_and_queue(self):
        order='/api/reading-orders'
        search='/api/reading-search'
        self.assertEqual(self.c.get(order).status_code,401)
        self.assertEqual(self.c.post(order,json={},headers={'X-Radar-Token':'fixture'}).status_code,403)
        for q in ('《庄子》','庄周'):
            result=self.c.post(search,json={'query':q},headers=self.headers)
            self.assertEqual(result.json['items'][0]['id'],self.key)
        self.assertEqual(self.c.get(order,headers=self.headers).json,{})
        for bad in ('../tmp','https://example.org','a'*40):
            self.assertGreaterEqual(self.c.post(order,json={'id':bad},headers=self.headers).status_code,400)
        for _ in range(2):
            data=self.c.post(order,json={'id':self.key},headers=self.headers).json
            self.assertEqual(list(data),[self.key])
            self.assertTrue(data[self.key]['pending'])
        from radar.core.config import load
        cfg=load(self.root)
        slug='local-'+'2'*20
        with self.assertRaises(ValueError):
            finish_order(cfg,dict(id=self.key,slug=slug))
        finish_order(cfg,dict(id=self.key,error='获取失败'))
        self.assertIn('error',self.c.get(order,headers=self.headers).json[self.key])
        self.c.post(order,json={'id':self.key},headers=self.headers)
        page=cfg.public_dir/'reader'/slug/'index.html'
        page.parent.mkdir(parents=True)
        page.write_text('index')
        finish_order(cfg,dict(id=self.key,slug=slug))
        self.assertEqual(self.c.post(order,json={'id':self.key},headers=self.headers).json[self.key]['slug'],slug)

    def test_raw_download_and_pinned_fallback(self):
        raw=b'book'
        key=hashlib.sha1(b'blob 4\0'+raw).hexdigest()
        args=(book_sources.WEN,key,4,'books/书 #1.epub')
        with patch.object(book_sources,'api') as api, patch.object(
                book_sources.subprocess,'check_output',return_value=raw) as fetch:
            self.assertEqual(book_sources.blob(*args),raw)
            api.assert_not_called()
            self.assertIn('/HEAD/books/%E4%B9%A6%20%231.epub',fetch.call_args.args[0][-1])
            api.return_value={'content':base64.b64encode(raw)}
            fetch.return_value=b'fake'
            self.assertEqual(book_sources.blob(*args),raw)
            api.assert_called_once_with(book_sources.WEN,'git/blobs/'+key)
            fetch.side_effect=subprocess.TimeoutExpired('curl',45)
            api.return_value={'content':base64.b64encode(b'fake')}
            with self.assertRaises(ValueError):
                book_sources.blob(*args)
            with self.assertRaises(ValueError):
                book_sources.blob('example.org',*args[1:])
            with self.assertRaises(ValueError):
                book_sources.blob(*args[:3],'../book.txt')

    def test_only_selected_blob_and_dedup(self):
        content=('测试正文'*100).encode()
        key=hashlib.sha1(b'blob %d\0'%len(content)+content).hexdigest()
        item=dict(self.row,repo=book_sources.DAI,size=len(content),path='子藏/庄子.txt')
        with patch.object(book_sources,'blob',return_value=b'x'*len(content)):
            with self.assertRaises(ValueError):
                book_sources.acquire(self.root,key,item,Path(books_mac.__file__),books_mac.atomic)
        with patch.object(book_sources,'blob',return_value=content) as fetch:
            for _ in range(2):
                slug=book_sources.acquire(self.root,key,item,Path(books_mac.__file__),books_mac.atomic)
            self.assertEqual(fetch.call_count,1)
            self.assertTrue((self.root/'.library'/(slug+'.json')).is_file())
        with patch.object(book_sources,'api') as network:
            book_sources.process(self.root,lambda _:b'[]',None,None,None)
            network.assert_not_called()
