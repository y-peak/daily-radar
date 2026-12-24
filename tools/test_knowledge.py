from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from radar import knowledge as kb


class BookIndex(TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        self.cfg=SimpleNamespace(data_dir=root/'data', public_dir=root/'public')
        for book in ['ai-agent','ai-infra']:
            folder=root/'public'/'reader'/book
            folder.mkdir(parents=True)
            (folder/'index.html').touch()
            for ch in ['ch01','ch02']:
                body=kb.anchors(f'<h2>循环</h2><p>共享概念 {book} {ch}</p><pre><code>stable_prefix = "标记"</code></pre>')
                (folder/(ch+'.html')).write_text(f'<div data-book-title="{book}" data-chapter="{ch}" data-chapter-title="章节"></div>'
                                                 f'<article class="book-content">{body}</article>笔记不入库')
        self.rebuild()

    def rebuild(self):
        kb.rebuild(self.cfg)

    def search(self,book='ai-agent',other=None):
        return kb.retrieve(self.cfg,book,'ch01','stable_prefix','',other)

    def test_no_leak_and_opt_in(self):
        hits,warnings=self.search()
        self.assertFalse(warnings)
        self.assertEqual({x['chapter'] for x in hits},{'ch01','ch02'})
        self.assertTrue(all(x['book']=='ai-agent' and x['anchor']==3 and '笔记' not in x['text'] for x in hits))
        self.assertEqual({x['book'] for x in self.search(other='ai-infra')[0]},{'ai-agent','ai-infra'})
        for name in ('../ai-agent',[],None,'/etc'):
            with self.assertRaises(ValueError):
                self.search(name)

    def test_invalidated_on_change_and_deleted_book(self):
        path=self.cfg.public_dir/'reader/ai-agent/ch01.html'
        path.write_text(path.read_text().replace('标记','新版本'))
        self.assertEqual(self.search()[0],[])
        self.rebuild()
        self.assertIn('新版本',str(self.search()[0]))
        path.unlink()
        with self.assertRaises(ValueError):
            self.search()

    def test_reuse_unchanged_index(self):
        with patch.object(kb,'chunks',side_effect=AssertionError):
            kb.rebuild(self.cfg)

    def test_flash_search(self):
        from unittest.mock import Mock
        model=Mock(timeout=30)
        model._post.return_value={'choices':[{'message':{
            'content':'{"keywords":"stable_prefix","chapters":[1,99,-1,1]}'}}]}
        with patch.object(kb,'query_mac',return_value={}) as query:
            hits,warnings=kb.retrieve(self.cfg,'ai-agent','ch01','哪个保持不动','',model=model)
            query.assert_called_once()
            self.assertEqual(list(query.call_args.args[1]),['ai-agent'])
        self.assertIn('全文检索',warnings[-1])
        self.assertEqual(hits[0]['chapter'],'ch02')
        self.assertEqual({x['book'] for x in hits},{'ai-agent'})
        model._post.assert_called_once()
        self.assertEqual(model._post.call_args.args[0]['model'],'deepseek-flash')
        self.assertEqual(model.timeout,30)

    def test_flash_failure(self):
        from unittest.mock import Mock
        for failure in [TimeoutError,KeyError]:
            model=Mock(timeout=30)
            model._post.side_effect=failure
            with patch.object(kb,'query_mac',return_value={}) as query:
                hits,warnings=kb.retrieve(self.cfg,'ai-agent','ch01','stable_prefix','','ai-infra',model)
                query.assert_called_once()
            self.assertIn('Flash',warnings[0])
            self.assertEqual({x['book'] for x in hits},{'ai-agent','ai-infra'})
            self.assertEqual(model.timeout,30)
            model._post.assert_called_once()

    def test_only_matching_editions_can_supply_hints(self):
        import json
        folder=self.cfg.data_dir/'reader-hints'
        folder.mkdir()
        path=folder/'ai-agent.json'
        path.write_text(json.dumps(dict(signature='v1',cards=dict(ch01=dict(hint='词条')))))
        self.assertEqual(kb.chapter_hints(self.cfg.data_dir,'ai-agent','v2'),{})
        self.assertEqual(kb.chapter_hints(self.cfg.data_dir,'ai-agent','v1'),{'ch01':'词条'})
        path.write_text('{')
        self.assertEqual(kb.chapter_hints(self.cfg.data_dir,'ai-agent','v1'),{})

    def test_vector_only_match_and_offline(self):
        with patch.object(kb,'query_mac',return_value={'ai-agent':{4:.89}}):
            hits,_=kb.retrieve(self.cfg,'ai-agent','ch01','unseen_phrase','')
            self.assertEqual([h['chapter'] for h in hits],['ch02'])
        with patch.object(kb,'query_mac',return_value={}):
            hits,_=self.search()
            self.assertTrue(hits)

    def test_migrate_legacy_database(self):
        import sqlite3
        from contextlib import closing
        path=self.cfg.data_dir/'reader-index/ai-agent.db'
        with closing(sqlite3.connect(path)) as db:
            db.execute('PRAGMA user_version=0')
            db.execute('ALTER TABLE passage ADD COLUMN vec')
        self.rebuild()
        with closing(sqlite3.connect(path)) as db:
            self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0],2)
            self.assertNotIn('vec',[r[1] for r in db.execute('PRAGMA table_info(passage)')])

    def test_keep_primary_citation(self):
        import sqlite3
        from contextlib import closing
        with closing(sqlite3.connect(self.cfg.data_dir/'reader-index/ai-agent.db')) as db:
            first=kb._rank(db,'stable_prefix','','ch01',{},'stable_prefix')[0]
            boosted=kb._rank(db,'stable_prefix','','ch01',{4:.95},'stable_prefix')
            self.assertEqual(first,boosted[0])
            self.assertEqual(boosted[1][0],'ch02')
