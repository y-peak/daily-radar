from contextlib import closing
import json
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock,patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import book_vectors as vec


class BookVectors(TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store=Path(tmp.name)
        self.enterContext(patch.object(vec,'STORE',self.store))
        self.sig='edition1'
        self.rows=[[i+1,'ch01','标题',i+1,'节','书文'] for i in range(17)]
        self.worker=Mock()
        self.worker.encode.side_effect=self.encode

    def encode(self,texts):
        item=Mock()
        item.tobytes.return_value=b'x'*10240
        return [item]*len(texts)

    def remote(self,cmd,data):
        if cmd.endswith(' list'):
            return json.dumps(['ai-agent',self.sig,'一本书']).encode()
        return json.dumps([self.sig,self.rows]).encode()

    def test_resume_and_rebuild(self):
        self.worker.encode.side_effect=[self.encode(self.rows[:16]),TimeoutError]
        with self.assertRaises(TimeoutError):
            vec.sync(self.remote,self.worker,'model')
        path=self.store/'ai-agent.db'
        self.assertFalse(path.exists())
        self.worker.encode.side_effect=self.encode
        vec.sync(self.remote,self.worker,'model')
        self.assertEqual(len(self.worker.encode.call_args.args[0]),1)
        self.worker.reset_mock()
        vec.sync(self.remote,self.worker,'model')
        self.worker.encode.assert_not_called()
        self.sig='edition2'
        vec.sync(self.remote,self.worker,'model')
        with closing(sqlite3.connect(path)) as db:
            self.assertEqual(db.execute('SELECT signature FROM edition').fetchone()[0],self.sig)
            self.assertEqual(db.execute('SELECT count(*) FROM passage').fetchone()[0],17)

    def test_bad_book_id(self):
        with self.assertRaises(ValueError):
            vec.sync(lambda *_:b'["../outside","sig","title"]',self.worker,'model')
        self.worker.encode.assert_not_called()
