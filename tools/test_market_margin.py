"""回放两融快照，包括旧报告里已落盘的空单元格。"""
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase

from radar.core import config, registry, render, store


class MarginTest(TestCase):
    date = '2026-12-26'

    @classmethod
    def setUpClass(cls):
        cls.cfg = config.load(Path(__file__).resolve().parents[1])
        cls.flow = registry.discover(cls.cfg.modules_dir)['market_flow']
        cls.env = render.make_env(cls.cfg)

    def data(self, *rows):
        raw = {'margin': list(rows), 'fetched_at': self.date}
        return self.flow.analyze(raw, None)

    def page(self, data, report=''):
        ctx = render._module_context(self.cfg, {}, self.flow, [self.date], self.date, data, report)
        return render._render_body(self.env, self.cfg, ctx)

    def test_missing_today_does_not_move_yesterdays_balance_to_today(self):
        data = self.data(
            dict(DIM_DATE='2026-12-25', RZYE=None, RZJME=None, ZDF=-1.2),
            dict(DIM_DATE='2026-12-24', RZYE=32e8, RZJME=-1e8, ZDF=0),
            dict(DIM_DATE='2026-12-23', RZYE=33e8, RZJME=0, ZDF=None))
        old_md = '| 日期 | 融资余额(亿) |\n|---|---:|\n| 2026-12-25 | None |'
        page = self.page(data, old_md)
        summary = page.split('两融（杠杆资金）</h2>')[1].split('<figure')[0]
        self.assertIn('2026-12-25', summary)
        self.assertIn('暂无数据', summary)
        self.assertNotIn('较前日', summary)
        self.assertNotIn('None', page)
        self.assertNotIn('32 亿', summary)
        balance, net, pct = page.split('<figure class="chart">')[1:]
        for chart in (balance, net):
            self.assertIn('12-24', chart)
            self.assertNotIn('12-25', chart)
        self.assertIn('12-25', pct.split('</figure>')[0])
        self.assertIsNone(data['margin']['rzye'])

    def test_missing_in_new_markdown_report(self):
        data = self.data(dict(DIM_DATE='2026-12-25', RZYE=None, RZJME=-2e8, ZDF=0))
        report = self.flow.report(data, SimpleNamespace(date=self.date))
        self.assertIn('暂无数据', report)
        self.assertIn('2026-12-25', report)
        self.assertNotIn('None', report)
        self.assertIn('-2.00 亿', self.page(data))

    def test_zero_negative_and_missing_previous(self):
        for prev in (0, 1e8, None):
            with self.subTest(previous=prev):
                data = self.data(dict(DIM_DATE='2026-12-25', RZYE=0, RZJME=0, ZDF=0),
                                 dict(DIM_DATE='2026-12-24', RZYE=prev, RZJME=-1e8))
                report = self.flow.report(data, SimpleNamespace(date=self.date))
                page = self.page(data, report)
                self.assertIn('0 亿', page)
                self.assertIn('0.00 亿', page)
                self.assertNotIn('None', page)
                if prev:
                    self.assertIn('-1.00 亿', page)
                else:
                    self.assertNotIn('去杠杆', page)
                if prev is None:
                    self.assertNotIn('较前日', page)

    def test_sparse_and_invalid_observations(self):
        for margin in ({'date': '2026-12-25', 'trend': None},
                       {'date': None, 'rzye': '-', 'trend': [None, {}, {'rzye': False}]},
                       {'rzye': float('nan'), 'rzjme': float('inf'), 'delta': 5}):
            data = self.data()
            data['margin'] = margin
            self.assertEqual(store._trend_for_module('market_flow', data, self.cfg.data_dir, []), {})
            page = self.page(data)
            self.assertIn('暂无数据', page)
            self.assertNotIn('None', page)
            self.assertNotIn('较前日', page)
            self.assertNotIn('<div class="charts">', page)
        data = self.data(dict(DIM_DATE='2026-12-25', RZYE=False, RZYEZB='-', ZDF='-'))
        report = self.flow.report(data, SimpleNamespace(date=self.date))
        self.assertIn('暂无数据', report)
