import json
import unittest
from radar import deep, source_notes
from tools.test_discovery import Stub


class DeepTest(unittest.TestCase):
    def test_revision(self):
        url='https://github.com/stablyai/orca'
        info={'rev':'unrelated'}
        snapshot={'insights':{url:info}}
        source_notes.apply(snapshot)
        self.assertNotIn('deep',info)
        info['rev']='93d952cc129982fffce1fd20a7070833fc16f208'
        source_notes.apply(snapshot)
        self.assertTrue(info['deep']['review'])
        self.assertGreater(len(info['deep']['files']),1)
        self.assertTrue(all(info['deep'][k] for k in deep.FIELDS))

    def test_evidence_changes_cache(self):
        url='https://github.com/example/project'
        row=dict(name='project',url=url)
        boards={k+'-'+p:[row] for k in ('github','skills') for p in ('daily','weekly','monthly')}
        snap=dict(boards=boards,insights={url:dict(kind='readme',summary='一条简介')})
        ev=dict(rows={url:dict(doc='项目文档',files=[])})
        jobs=list(deep.prepare(snap,ev))
        self.assertEqual(len(jobs),1)
        ev['rows'][url]['files'].append(dict(path='main.py',symbols=[]))
        self.assertNotEqual(jobs[0][1],next(deep.prepare(snap,ev))[1])

    def test_incomplete(self):
        with self.assertRaises(KeyError):
            deep.generate(Stub(),'example')
