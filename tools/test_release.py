"""用隔离的站点模拟采集、重建与回退。"""
import json
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event, Thread
from unittest import TestCase
from unittest.mock import patch

from radar import web
from radar.core import config, publication, render, runner, store
from radar.core.module import Context, Module


class Sample(Module):
    name = 'sample'
    title = '样本'

    def collect(self, ctx):
        return {'value': 'fresh'}


class Missing(Module):
    name = 'missing'
    title = '暂缺'

    def collect(self, ctx):
        raise TimeoutError('private-message')


class ReleaseTest(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.cfg = cfg = config.load(Path(temp.name))
        shutil.copytree(Path(__file__).resolve().parents[1] / 'radar/templates', cfg.template_dir)
        cfg.static_dir.mkdir()
        (cfg.static_dir / 'app.js').write_text('/* test */')
        self.app = cfg.section('app')
        self.source = Sample()
        self.ctx = Context(cfg, '2026-12-26', cfg.data_dir, cfg.public_dir, None)
        self.day = self.ctx.data_path('sample')
        store.write_json(self.day, {'value': 'original'})
        with patch.dict('os.environ', RADAR_TOKEN=''):
            self.client = web.create_app(cfg.root).test_client()
        self.fp = self.build()['fingerprint']
        self.home = cfg.public_dir / 'index.html'

    def build(self):
        return render.build_site(self.cfg, self.app, [self.source], log=lambda _: None)

    def run_sources(self, *sources, **kwargs):
        return runner.run_all(self.cfg, self.app, list(sources) or [self.source],
                              self.ctx, log=lambda _: None, **kwargs)

    def status(self):
        answer = self.client.get('/api/status')
        self.assertEqual(answer.status_code, 200)
        return answer.get_json()

    def assert_live(self, fp):
        for page in self.cfg.public_dir.rglob('*.html'):
            self.assertIn('data-fingerprint="' + fp + '"', page.read_text())
        status = self.status()
        self.assertEqual(status['fingerprint'], fp)
        return status

    def test_reader_chapter_and_link_must_exist_before_switch(self):
        class Reader(Module):
            name = 'reader'
            title = '书房'

            def extra_pages(self, ctx):
                return [('reader/book/index.html', '<a href="/reader/book/a.html">a</a>'),
                        ('reader/book/a.html', 'ok')]

        folder = self.cfg.modules_dir / 'reader'
        folder.mkdir(parents=True)
        (folder / 'template.html').write_text('<a href="/reader/book/">book</a>')
        store.write_json(self.ctx.data_path('reader'),
                         {'books': [{'slug': 'book', 'chapters': [{'slug': 'a'}, {'slug': 'b'}]}]})
        with self.assertRaises((ValueError, FileNotFoundError)):
            render.build_site(self.cfg, self.app, [Reader()], log=lambda _: None)
        self.assert_live(self.fp)

    def test_unpublished_writes_and_same_day_rebuild(self):
        before = self.assert_live(self.fp)
        self.assertTrue(before['published_at'])
        manifest = store.read_json(self.cfg.public_dir / '.radar-release.json')
        self.assertEqual(manifest['fingerprint'], self.fp)
        self.assertEqual(manifest['modules'], before['modules'])
        self.assertNotIn('hero', str(manifest))
        self.assertEqual(self.build()['fingerprint'], self.fp)
        store.write_json(self.day, {'value': 'larger but unpublished'})
        store.save_index(self.cfg.data_dir, {'modules': []})
        self.assertEqual(self.assert_live(self.fp)['modules'], before['modules'])
        new = self.build()['fingerprint']
        self.assertNotEqual(new, self.fp)
        self.assert_live(new)

    def test_ui_only_publication_changes_once(self):
        (self.cfg.static_dir / 'app.js').write_text('/* changed */')
        self.assert_live(self.fp)
        changed = self.build()['fingerprint']
        self.assertNotEqual(changed, self.fp)
        self.assertEqual(changed, self.build()['fingerprint'])
        self.assert_live(changed)
        tpl = self.cfg.template_dir / 'base.html'
        tpl.write_text(tpl.read_text().replace('</body>', '<p>新版</p></body>'))
        self.assertNotEqual(changed, self.build()['fingerprint'])

    def test_cli_owns_refresh_until_finished(self):
        with patch.object(web, '_state', dict(web._state)), patch.object(web.threading, 'Thread') as worker:
            with patch.object(web.registry, 'discover', return_value={'sample': self.source}):
                with patch.dict('os.environ', RADAR_TOKEN=''):
                    client = web.create_app(self.cfg.root).test_client()

            @publication.serialized
            def inside(cfg):
                response = client.post('/api/refresh')
                self.assertEqual(response.status_code, 409)
                self.assertTrue(response.get_json()['busy'])
            inside(self.cfg)
            worker.assert_not_called()

    def test_readers_cannot_see_a_candidate_when_index_write_fails(self):
        entered, done = Event(), Event()
        viewed = []

        def reader():
            entered.set()
            viewed.append(self.status()['fingerprint'])
            with self.client.get('/') as page:
                viewed.append(self.fp if self.fp.encode() in page.data else 'wrong release')
            done.set()

        thread = Thread(target=reader, daemon=True)
        def fail(*_):
            thread.start()
            self.assertTrue(entered.wait(1))
            self.assertFalse(done.wait(.08))
            raise OSError('save failed')

        with patch('radar.core.render.save_index', side_effect=fail), self.assertRaises(OSError):
            self.run_sources()
        self.assertTrue(done.wait(2))
        self.assertEqual(viewed, [self.fp, self.fp])

    def test_all_sources_failed_do_not_report_partial_success(self):
        run = self.run_sources(Missing(), all_modules=[self.source, Missing()])
        self.assertEqual(run['status'], 'failed')
        self.assertEqual(run['stage'], 'collect')
        self.assertEqual(self.status()['last_run']['failed'], 1)

    def test_legacy_page_wins_over_modified_inputs(self):
        (self.cfg.public_dir / '.radar-release.json').unlink(missing_ok=True)
        old_index = store.load_index(self.cfg.data_dir)
        old_index.pop('fingerprint', None)
        store.save_index(self.cfg.data_dir, old_index)
        store.write_json(self.day, {'value': 'changed contents'})
        self.assert_live(self.fp)

    def test_start_is_visible_failure_is_recorded_once(self):
        def fail(*_):
            running = self.assert_live(self.fp)
            self.assertTrue(running['busy'])
            self.assertEqual(running['last_run']['status'], 'running')
            self.assertEqual(running['last_run']['stage'], 'render')
            raise TypeError('private-message')

        with patch('radar.core.render._render_site', side_effect=fail), self.assertRaises(TypeError):
            self.run_sources()
        status = self.assert_live(self.fp)
        self.assertFalse(status['busy'])
        self.assertIn('TypeError', status['error'])
        self.assertIn('数据格式', status['error'])
        self.assertNotIn('private-message', json.dumps(status))
        run, = store.load_runs(self.cfg.data_dir)
        self.assertEqual((run['stage'], run['status']), ('render', 'failed'))
        self.assertTrue(run['started_at'] and run['finished_at'])
        self.assertEqual(run['ok'], 1)
        self.assertEqual(run['site']['pages'], 0)

    def test_switch_or_index_error_keeps_last_release(self):
        old = (self.cfg.data_dir / 'index.json').read_bytes()
        for name in ('radar.core.publication.exchange', 'radar.core.render.save_index'):
            with self.subTest(name=name):
                with patch(name, side_effect=OSError('private-message')), self.assertRaises(OSError):
                    self.run_sources()
                status = self.assert_live(self.fp)
                self.assertEqual(status['last_run']['stage'], 'publish')
                self.assertEqual(status['last_run']['status'], 'failed')
                self.assertIn('OSError', status['error'])
                self.assertEqual((self.cfg.data_dir / 'index.json').read_bytes(), old)
        self.assertEqual(len(store.load_runs(self.cfg.data_dir)), 2)
        new = self.run_sources()['site']['fingerprint']
        status = self.assert_live(new)
        self.assertNotEqual(new, self.fp)
        self.assertFalse(status['error'])
        self.assertEqual(status['last_run']['status'], 'ok')

    def test_keep_recovery_copy_even_if_rollback_itself_is_unavailable(self):
        original = self.home.read_bytes()
        swap = publication.exchange
        count = 0

        def fail_second(*args):
            nonlocal count
            count += 1
            if count == 2:
                raise OSError('rollback unavailable')
            return swap(*args)

        with patch('radar.core.publication.exchange', side_effect=fail_second), \
             patch('radar.core.render.save_index', side_effect=OSError('save failed')), \
             self.assertRaises(OSError):
            self.run_sources()
        previous = self.cfg.root / '.public.radar-previous'
        self.assertEqual((previous / 'index.html').read_bytes(), original)
        self.assertEqual(store.read_json(previous / '.radar-release.json')['fingerprint'], self.fp)
        self.assertEqual(self.status()['last_run']['status'], 'failed')

    def test_previous_rotation_failure_does_not_commit_the_candidate(self):
        live = self.home.read_bytes()
        before = (self.cfg.data_dir / 'index.json').read_bytes()
        with patch.object(Path, 'rename', side_effect=OSError('no rename')), self.assertRaises(OSError):
            self.run_sources()
        self.assertEqual(self.home.read_bytes(), live)
        self.assertEqual((self.cfg.data_dir / 'index.json').read_bytes(), before)
        self.assert_live(self.fp)

    def test_partial_source_failure_and_build_only_are_distinct(self):
        store.write_json(self.cfg.data_dir / 'missing/2026-12-24.json', {'value': 'stale'})
        run = self.run_sources(self.source, Missing())
        status = self.assert_live(run['site']['fingerprint'])
        self.assertEqual(status['last_run']['status'], 'partial')
        self.assertEqual(status['last_run']['failed'], 1)
        self.assertEqual({m['latest'] for m in status['modules']}, {'2026-12-26', '2026-12-24'})
        self.assertNotIn('private-message', json.dumps(status))
        self.assertNotIn(str(self.cfg.root), json.dumps(status))
        runner.rebuild(self.cfg, self.app, [self.source, Missing()], log=lambda _: None)
        status = self.assert_live(run['site']['fingerprint'])
        self.assertEqual(status['last_run']['kind'], 'build')
        self.assertEqual(status['last_collection']['status'], 'partial')
        self.assertEqual(len(store.load_runs(self.cfg.data_dir)), 2)

    def test_cli_failure_and_interrupted_run_are_not_busy_forever(self):
        with patch('radar.core.render._render_site', side_effect=ValueError('private-message')):
            with self.assertRaises(ValueError):
                runner.rebuild(self.cfg, self.app, [self.source], log=lambda _: None)
        self.assertEqual(self.assert_live(self.fp)['last_run']['stage'], 'render')
        store.record_run(self.cfg.data_dir, {'id': 'abandoned', 'status': 'running',
                                             'stage': 'render', 'kind': 'collect'})
        frozen = self.assert_live(self.fp)
        self.assertFalse(frozen['busy'])
        self.assertEqual(frozen['last_run']['status'], 'interrupted')
        self.assertTrue(frozen['error'])

    def test_no_site_and_dry_run_never_replace_a_release(self):
        self.ctx.dry_run = True
        self.run_sources()
        self.assertFalse(store.load_runs(self.cfg.data_dir))
        self.ctx.dry_run = False
        self.run_sources(skip_site=True)
        self.assertEqual(self.assert_live(self.fp)['last_run']['site']['pages'], 0)

    def test_legacy_errors_are_not_sent_to_browser(self):
        store.record_run(self.cfg.data_dir, {'started_at': '2026-12-26T08:00:00', 'failed': 1,
            'modules': [{'name': 'a', 'error': 'OSError: private-message'}],
            'site': {'pages': 9, 'public_dir': str(self.cfg.root)}})
        raw = json.dumps(self.status())
        self.assertNotIn('private-message', raw)
        self.assertNotIn(str(self.cfg.root), raw)
