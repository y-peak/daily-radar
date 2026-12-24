import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from radar.web import create_app
from radar.library import ingest
from tools import books_mac
from tools.books_mac import imported


class LibraryTest(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)

    def test_epub_order_and_text_only(self):
        p=self.root/'书.epub'
        with ZipFile(p,'w') as z:
            z.writestr('META-INF/container.xml','<root><rootfile full-path="OPS/book.opf"/></root>')
            z.writestr('OPS/book.opf','<package><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/><spine><itemref idref="b"/><itemref idref="a"/></spine></package>')
            for name in 'ab':
                z.writestr('OPS/'+name+'.xhtml','<html><body><h1>'+name+'</h1><script>BAD</script><p>中文</p></body></html>')
        book=imported(p)
        self.assertEqual([c[0] for c in book['parts']],['b','a'])
        self.assertNotIn('BAD',str(book))
        with ZipFile(p,'a') as z:
            z.writestr('META-INF/encryption.xml','')
        with self.assertRaises(ValueError):
            imported(p)

    def test_txt_markdown_and_immutable(self):
        for suffix in ['md','txt']:
            path=self.root/('笔记.'+suffix)
            path.write_text('# 故事\n正文\n# 人物\n另一章'+suffix)
            book=imported(path)
            self.assertEqual(len(book['parts']),2)
            raw=json.dumps(book).encode()
            ingest(self.root,book['slug'],raw)
            with self.assertRaises(ValueError):
                ingest(self.root,'../unsafe',raw)
            with self.assertRaises(ValueError):
                ingest(self.root,book['slug'],json.dumps(dict(book,title='别名')).encode())

    def test_no_speculative_download(self):
        dest=self.root/'.library'
        with patch.object(books_mac.subprocess,'check_output') as fetch, patch.object(
                books_mac,'classic',return_value={'slug':'pg-23839'}):
            fetch.return_value=b'fixture'
            books_mac.prepare(self.root,dest)
            fetch.assert_not_called()
            books_mac.prepare(self.root,dest,['pg-23839'])
            books_mac.prepare(self.root,dest,['pg-23839'])
            fetch.assert_called_once()
            self.assertIn('pg23839.txt',fetch.call_args.args[0][-1])
            self.assertEqual([f.name for f in dest.iterdir()],['pg-23839.json'])

    def test_pick_only_requested(self):
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            c=create_app(self.root).test_client()
        url='/api/reading-picks'
        h={'X-Radar-Token':'fixture','X-Reading':'1'}
        self.assertEqual(c.get(url).status_code,401)
        self.assertEqual(c.get(url,headers=h).json['chosen'],[])
        self.assertEqual(c.post(url,json={'slug':'pg-99999'},headers=h).status_code,400)
        for _ in range(2):
            self.assertEqual(c.post(url,json={'slug':'pg-27166'},headers=h).json,
                             {'chosen':['pg-27166'],'ready':[]})

    def test_mac_notes(self):
        data={'pg-23839':{'version':2,'data':{'reading':{'title':'论语','lastTitle':'学而'},
            'notes':{'part-001':'测试笔记'},'lines':{'part-001':['摘录']}}}}
        out=self.root/'阅读笔记'
        out.mkdir()
        with patch.object(books_mac,'ROOT',self.root), patch.object(
                books_mac.subprocess,'check_output',return_value=json.dumps(data).encode()):
            books_mac.sync(self.root,{'PEAK_SSH_KEY':'test','PEAK_TARGET':'test'})
        self.assertIn('测试笔记',(out/'pg-23839.txt').read_text())
        self.assertIn('摘录',(out/'pg-23839.txt').read_text())
        self.assertEqual(json.loads((out/'pg-23839.json').read_text()),data['pg-23839'])

    def test_sync_and_ai(self):
        (self.root/'public/reader/ai-agent').mkdir(parents=True)
        (self.root/'public/reader/ai-agent/index.html').touch()
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            c=create_app(self.root).test_client()
        url='/api/reading/ai-agent'
        self.assertEqual(c.get(url).status_code,401)
        h={'X-Radar-Token':'fixture'}
        self.assertEqual(c.post(url,json={},headers=h).status_code,403)
        h['X-Reading']='1'
        item={'version':0,'data':{'reading':{},'notes':{'ch01':'测试'},'lines':{}}}
        self.assertEqual(c.post(url,json=item,headers=h).status_code,200)
        self.assertEqual(c.post(url,json=item,headers=h).status_code,409)
        self.assertEqual(c.get(url,headers=h).json['data'],item['data'])
        with patch('radar.library.LLM') as llm:
            model=llm.return_value
            model.provider='deepseek'
            model.base_url='https://api.deepseek.com'
            model._post.return_value={'choices':[{'message':{'content':'回答'}}]}
            payload={'question':'理解','excerpt':'节选'}
            model.stream_text.return_value=iter(['简答','\n\n例子'])
            streamed=c.post('/api/reading-help',json=dict(payload,mode='screen'),headers=h)
            self.assertEqual([json.loads(line) for line in streamed.data.splitlines()],
                             [{'text':'简答'},{'text':'\n\n例子'},{'done':True}])
            self.assertNotIn('测试',str(model.stream_text.call_args))
            for _ in range(19):
                self.assertEqual(c.post('/api/reading-help',json=payload,headers=h).json['answer'],'回答')
            self.assertEqual(c.post('/api/reading-help',json=payload,headers=h).status_code,429)
            self.assertNotIn('测试',str(model._post.call_args))

    def test_title_lookup_and_unavailable_copy(self):
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            c=create_app(self.root).test_client()
        folder=self.root/'data'/'reader-private'
        folder.mkdir(parents=True,exist_ok=True)
        (folder/'pg-catalog.json').write_text(json.dumps({'titles':{'24226':'史記'}}))
        h={'X-Radar-Token':'fixture','X-Reading':'1'}
        def lookup(title):
            return c.post('/api/reading-find',json={'title':title},headers=h).json
        self.assertEqual(c.post('/api/reading-find',json={'title':'书'}).status_code,401)
        self.assertIn('未找到',lookup('示例书名')['error'])
        self.assertEqual(lookup('史记'),{'slug':'pg-24226'})
        self.assertEqual(c.get('/api/reading-picks',headers=h).json['chosen'],[])
        raw=self.root/'示例，书名.txt'
        raw.write_text('阅读内容')
        doc=imported(raw)
        ingest(self.root/'data'/'library',doc['slug'],json.dumps(doc).encode())
        self.assertEqual(lookup('示例书名'),{'slug':doc['slug']})

    def test_shiji_requires_matching_text(self):
        edition=next(e for e in books_mac.CLASSICS if e[0]==24226)
        with self.assertRaises(ValueError):
            books_mac.classic(b'bad',edition)
        body='史記\n*** START OF BOOK ***\n'+('第一段。'*5000)+'\n*** END OF BOOK ***'
        parsed=books_mac.classic(body.encode(),edition)
        self.assertEqual(parsed['slug'],'pg-24226')
        self.assertEqual(len(parsed['parts']),2)
