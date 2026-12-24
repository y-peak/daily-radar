from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from radar import knowledge as kb


class V:
    def tobytes(self):
        return b'0000'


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
        with patch.object(kb,'encode',side_effect=lambda texts:[V() for _ in texts]):
            kb.rebuild(self.cfg)

    def search(self,book='ai-agent',other=None):
        with patch.object(kb,'encode',side_effect=ImportError):
            return kb.retrieve(self.cfg,book,'ch01','stable_prefix','',other)

    def test_no_leak_and_opt_in(self):
        hits,warnings=self.search()
        self.assertTrue(warnings)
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
        with patch.object(kb,'encode',side_effect=AssertionError):
            kb.rebuild(self.cfg)

    def test_flash_search(self):
        from unittest.mock import Mock
        model=Mock(timeout=30)
        model._post.return_value={'choices':[{'message':{
            'content':'{"keywords":"stable_prefix","chapters":[1,99,-1,1]}'}}]}
        with patch.object(kb,'encode') as encode:
            hits,warnings=kb.retrieve(self.cfg,'ai-agent','ch01','哪个保持不动','',model=model)
            encode.assert_not_called()
        self.assertFalse(warnings)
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
            with patch.object(kb,'encode',side_effect=ImportError) as encode:
                hits,warnings=kb.retrieve(self.cfg,'ai-agent','ch01','stable_prefix','','ai-infra',model)
                encode.assert_called_once()
            self.assertIn('Flash',warnings[0])
            self.assertEqual({x['book'] for x in hits},{'ai-agent','ai-infra'})
            self.assertEqual(model.timeout,30)
            model._post.assert_called_once()
