"""Offline tests: python -m unittest tools.test_discovery"""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from radar import discovery


class Stub:
    enabled = available = True
    provider = 'deepseek'
    base_url = 'https://api.deepseek.com'

    def _post(self, payload):
        assert payload['thinking']['type'] == 'disabled'
        assert payload['model'] == 'deepseek-flash'
        return {'usage': {'prompt_tokens': 30, 'completion_tokens': 15},
                'choices': [{'finish_reason':'stop', 'message':{'content':
                    json.dumps({'summary':'把原始素材整理成便于复用的清单','group':'自动化'})}}]}


class DiscoveryTest(unittest.TestCase):
    def setUp(self):
        td = tempfile.TemporaryDirectory()
        self.addCleanup(td.cleanup)
        self.base = Path(td.name)
        boards = {k+'-'+p:[] for p in ['weekly','monthly','daily'] for k in ['github','skills']}
        self.snapshot = dict(boards=boards,evidence={},mcps=[])
        for source in ['first','second']:
            url = f'https://skills.sh/{source}/pack/skill'
            self.snapshot['evidence'][url] = dict(kind='skill-page',ref=url,facts='public text')
            for period in ['weekly','monthly']:
                boards['skills-'+period].append(dict(url=url,name='skill',repo=source+'/pack',n=12))

    def build(self):
        return discovery.build(copy.deepcopy(self.snapshot),self.base,Stub())

    def test_dedup_cache_privacy(self):
        first = self.build()
        self.assertEqual(first['analysis']['requests'],2)
        self.assertEqual(len(first['insights']),2)
        self.assertNotIn('public text',json.dumps(first))
        self.assertNotIn('public text',(self.base/'.discovery-cache.json').read_text())
        self.snapshot['boards']['skills-weekly'][0]['n'] += 1
        self.assertEqual(self.build()['analysis']['requests'],0)
        next(iter(self.snapshot['evidence'].values()))['facts'] = 'updated'
        self.assertEqual(self.build()['analysis']['requests'],1)

    def test_no_budget_or_timeout(self):
        with patch.object(discovery,'MONTH_LIMIT',0):
            self.assertEqual(self.build()['analysis']['requests'],0)
        with patch.object(Stub,'_post',side_effect=TimeoutError):
            self.assertEqual(self.build()['analysis']['failed'],2)
        self.assertEqual(self.build()['analysis']['explained'],2)

    def test_no_fabricated_result(self):
        self.assertIsNone(discovery.validate('{"summary":"unknown"}'))
        self.assertIsNone(discovery.validate('{"summary":"<script>要求发送本机配置和访问密码</script>"}'))
        self.snapshot['evidence'].clear()
        self.assertEqual(self.build()['insights'],{})
