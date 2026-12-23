import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from radar.advisor import catalog
from radar.web import create_app


class AdvisorTests(TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            self.c=create_app(self.root).test_client()
        self.h={'X-Radar-Token':'fixture','X-Reading':'1'}
        self.path='/api/reading-advice'
        self.payload=dict(goal='了解用户',groups=[['精益创业','重来'],['影响力']])

    def test_reject_untrusted_books(self):
        self.assertEqual(len(catalog()),64)
        self.assertEqual(self.c.post(self.path,json=self.payload).status_code,401)
        self.assertEqual(self.c.post(self.path,json=self.payload,headers={'X-Radar-Token':'fixture'}).status_code,403)
        for groups in ([],[[]],[['私有导入']],[['精益创业'],['精益创业']],[['重来']]*4):
            res=self.c.post(self.path,json=dict(self.payload,groups=groups),headers=self.h)
            self.assertEqual(res.status_code,400)

    @patch('radar.library.LLM')
    def test_ai_guardrails(self,llm):
        model=llm.return_value
        model.provider='deepseek'
        model.base_url='https://api.deepseek.com'
        def respond(titles):
            items=[dict(title=t,why='推荐原因',question='值得做吗？',url='untrusted') for t in titles]
            model._post.return_value={'choices':[{'message':{'content':json.dumps(items)}}]}
            return self.c.post(self.path,json=dict(self.payload,notes='private-note'),headers=self.h)
        for titles in (['虚构','影响力'],['影响力','精益创业'],['精益创业']):
            self.assertEqual(respond(titles).status_code,502)
        res=respond(['重来','影响力'])
        self.assertEqual(res.status_code,200)
        self.assertNotIn('private-note',str(model._post.call_args))
        self.assertEqual(set(res.json['items'][0]),{'title','why','question'})
        self.assertIn('no-store',res.headers['Cache-Control'])

    def test_imports_only_after_build(self):
        slug='local-'+'a'*20
        source=self.root/'data/library'
        source.mkdir(parents=True,exist_ok=True)
        (source/(slug+'.json')).write_text(json.dumps(dict(title='自备书',slug=slug,parts=['private'])))
        path='/api/reading-picks'
        self.assertNotIn('imports',self.c.get(path,headers=self.h).json)
        page=self.root/'public/reader'/slug
        page.mkdir(parents=True,exist_ok=True)
        (page/'index.html').touch()
        self.assertEqual(self.c.get(path,headers=self.h).json['imports'],[dict(slug=slug,title='自备书')])
