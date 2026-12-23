import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock

from radar.web import create_app
from tools import weread_mac as wr


class WeReadTest(unittest.TestCase):
    def test_exact_public_only(self):
        book=dict(title='思考，快与慢',bookId='123',readerLink='https://weread.qq.com/web/reader/test')
        call=Mock(return_value={'book':{'progress':1}})
        for books in ([],[dict(book,secret=1)],[book,book],[dict(book,title='思考快与慢导读')]):
            self.assertIn('message',wr.match('思考快与慢',books,call))
        call.assert_not_called()
        self.assertEqual(wr.match('思考快与慢',[book],call),dict(progress=1,reader=book['readerLink']))
        call.assert_called_once_with('/book/getprogress',bookId='123')
        for link in ('javascript:alert(1)','https://weread.qq.com.evil/a','https://bad@weread.qq.com',
                     'https://weread.qq.com/a?token=bad','http://weread.qq.com'):
            self.assertIsNone(wr.link(link))

    def test_sync_minimal(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(wr,'KEY',Path(tmp)/'key'),patch.object(wr,'request') as api:
            api.side_effect=[{'books':[dict(bookId='123',title='选书'),dict(bookId='456',title='不传')]},
                             {'book':{'progress':0}}]
            remote=Mock(return_value=json.dumps(['选书']))
            wr.sync(remote,'fixture')
            payload=remote.call_args.args[1]
            self.assertEqual(json.loads(payload)['items'],{'选书':{'progress':0}})
            self.assertNotIn(b'fixture',payload)
            self.assertEqual(wr.KEY.stat().st_mode & 0o777,0o600)
            wr.sync(remote,disconnect=True)
            self.assertFalse(wr.KEY.exists())

    def test_follow(self):
        with tempfile.TemporaryDirectory() as tmp,patch.dict('os.environ',RADAR_TOKEN='test'):
            c=create_app(Path(tmp)).test_client()
            h={'X-Radar-Token':'test','X-Reading':'1'}
            url='/api/reading-weread'
            self.assertEqual(c.post(url,json={}).status_code,401)
            self.assertEqual(c.post(url,json={},headers=h).status_code,400)
            for _ in range(2):
                self.assertEqual(c.post(url,json={'title':'选书'},headers=h).status_code,200)
            response=c.get('/api/reading-picks',headers=h)
            self.assertEqual(response.json['weread']['titles'],['选书'])
            self.assertIn('no-store',response.headers['Cache-Control'])
