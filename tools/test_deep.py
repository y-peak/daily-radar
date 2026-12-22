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

    def test_thinking_selection(self):
        url='https://github.com/example/project'
        row=dict(name='project',url=url,state='saved')
        boards={k+'-'+p:[] for k in ('github','skills') for p in ('daily','weekly','monthly')}
        snap=dict(boards=boards,insights={url:dict(kind='readme',rev='abc',summary='项目简介')})
        ev=dict(rows={url:dict(doc='说明文档',files=[])})
        boards['github-daily']=[dict(url=str(i)) for i in range(10)]+[row]
        ordinary=next(deep.prepare(snap,ev))
        self.assertFalse(ordinary[-1])
        boards['github-monthly']=[row]
        jobs=list(deep.prepare(snap,ev))
        self.assertEqual(len(jobs),1)
        self.assertTrue(jobs[0][-1])
        self.assertNotEqual(jobs[0][1],ordinary[1])
        row['state']='failed'
        self.assertEqual(next(deep.prepare(snap,ev))[1],ordinary[1])
        row['state']='saved'
        snap['insights'][url]['kind']='skill-file'
        self.assertTrue(next(deep.prepare(snap,ev))[-1])
        ev['rows'][url]['doc']=''
        self.assertFalse(next(deep.prepare(snap,ev))[-1])

    def test_high_request_and_final_fields_only(self):
        class Capture:
            def _post(self,payload):
                self.request=payload
                text=dict.fromkeys((*deep.FIELDS,'tradeoff'),'产品适用范围')
                return dict(choices=[dict(finish_reason='stop',message=dict(
                    content=json.dumps(text),reasoning_content='unused'))],
                    usage=dict(prompt_tokens=23,completion_tokens=80))
        llm=Capture()
        item,inp,out=deep.generate(llm,'test',True)
        self.assertEqual(llm.request['thinking'],{'type':'enabled'})
        self.assertEqual(llm.request['reasoning_effort'],'high')
        self.assertNotIn('temperature',llm.request)
        self.assertGreater(llm.request['max_tokens'],deep.OUTPUT)
        self.assertEqual(set(item),set(deep.FIELDS)|{'tradeoff','thinking'})
        self.assertEqual((inp,out),(23,80))
        repo,rev=next(iter(source_notes.NOTES))
        entry=dict(rev=rev,deep=dict(item,model=deep.d.MODEL,at='today'))
        source_notes.apply({'insights':{'https://github.com/'+repo:entry}})
        self.assertTrue(entry['deep']['review'])
        self.assertEqual(entry['deep']['tradeoff'],item['tradeoff'])
        self.assertEqual(entry['deep']['design'],source_notes.NOTES[repo,rev]['design'])
