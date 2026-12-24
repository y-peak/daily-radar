import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import sys

from radar.core.publication import staging
from radar import jobs
from radar.web import create_app
from tools.mac_job import execute


def candidate(root, value):
    (root/'static').mkdir()
    for name in ('index.html','manifest.json','static/app.js'):
        (root/name).write_text(value)


class PublicationTest(TestCase):
    def setUp(self):
        folder=TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root=Path(folder.name)
        self.live=self.root/'public'
        self.live.mkdir()
        candidate(self.live,'stable')

    def test_failed_build_does_not_unpublish(self):
        with self.assertRaises(RuntimeError):
            with staging(self.live,lambda:None) as new:
                candidate(new,'candidate')
                self.assertEqual((self.live/'index.html').read_text(),'stable')
                raise RuntimeError()
        self.assertEqual((self.live/'index.html').read_text(),'stable')
        with self.assertRaises(FileNotFoundError):
            with staging(self.live,lambda:None):
                pass
        self.assertEqual((self.live/'index.html').read_text(),'stable')

    def test_restore_on_index_error_and_keep_last(self):
        def fail():
            raise OSError('test')
        with self.assertRaisesRegex(OSError,'test'):
            with staging(self.live,fail) as stage:
                candidate(stage,'broken')
        self.assertEqual((self.live/'index.html').read_text(),'stable')
        for label in ('next','latest'):
            with staging(self.live,lambda:None) as stage:
                candidate(stage,label)
        self.assertEqual((self.live/'index.html').read_text(),'latest')
        self.assertEqual((self.root/'.public.radar-previous/index.html').read_text(),'next')

    def test_timeout_and_health(self):
        self.assertEqual(execute([sys.executable,'-c','import time; time.sleep(20)'],.1),'timeout')
        folder=self.root/'data/reader-private'
        jobs.receipt(folder,'fetch','ok')
        jobs.receipt(folder,'fetch','volume')
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            client=create_app(self.root).test_client()
        path='/api/reading-jobs'
        self.assertEqual(client.get(path).status_code,401)
        snapshot=client.get(path,headers={'X-Radar-Token':'fixture'}).json
        self.assertTrue(snapshot['fetch']['success'])
        self.assertEqual(snapshot['fetch']['state'],'volume')
        self.assertEqual(snapshot['fetch']['pending'],0)
        self.assertTrue(snapshot['books']['stale'])
        self.assertNotIn(str(self.root),json.dumps(snapshot))
        with self.assertRaises(ValueError):
            jobs.receipt(folder,'../bad','ok')

    def test_failed_stream_and_request_release_slot(self):
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            client=create_app(self.root).test_client()
        data={'question':'test','excerpt':'example'}
        headers={'X-Radar-Token':'fixture','X-Reading':'1'}
        with patch('radar.library.LLM') as llm:
            model=llm.return_value
            model.provider='deepseek'
            model.base_url='https://api.deepseek.com'
            model._post.side_effect=TimeoutError()
            model.stream_text.return_value=iter([' '])
            self.assertEqual(client.post('/api/reading-help',json=data,headers=headers).status_code,502)
            stream=client.post('/api/reading-help',json=dict(data,mode='screen'),headers=headers)
            self.assertIn(b'"error":true',stream.data)
        ledger=json.loads((self.root/'data/reader-private/usage').read_text())
        self.assertEqual(ledger.pop('attempts'),2)
        self.assertEqual(list(ledger.values()),[0])

    def test_builds_queue_and_nested_call_is_safe(self):
        from radar.core.publication import serialized
        from threading import Event, Thread
        from types import SimpleNamespace
        config=SimpleNamespace(public_dir=self.live)
        entered,started=Event(),Event()

        @serialized
        def build(cfg):
            entered.set()

        def other():
            started.set()
            build(config)

        @serialized
        def collect(cfg):
            worker=Thread(target=other,daemon=True)
            worker.start()
            self.assertTrue(started.wait(1))
            self.assertFalse(entered.wait(.12))
            build(cfg)
            self.assertTrue(entered.is_set())
            entered.clear()
            return worker

        worker=collect(config)
        worker.join(2)
        self.assertTrue(entered.is_set())

    def test_metadata_only(self):
        from types import ModuleType
        # The ranking checkout is not required to analyze a synthetic source fixture.
        with patch.dict(sys.modules,{'evidence':ModuleType('evidence')}), patch.object(sys,'path',sys.path.copy()):
            from tools.deep_mac import body_map
        py='def handle():\n    # fake_call()\n    if available():\n        return emit_result("private value")'
        data=body_map('server.py',py)
        self.assertEqual(data[1]['calls'],[(3,'available'),(4,'emit_result')])
        self.assertNotIn('private value',str(data))
        self.assertEqual(data[1]['parser'],'ast')
        js='function handler() {\n // fake_call()\n return send_data("opaque()");\n}\nouter_call();'
        self.assertEqual(body_map('main.ts',js)[1]['calls'],[(3,'send_data')])
