import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch

from radar.web import create_app


class NarrationTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            self.client=create_app(Path(temp.name)).test_client()
        self.path='/api/reading-voice'
        self.headers={'X-Radar-Token':'fixture','X-Reading':'1'}

    @patch('radar.narration.synthesize')
    def test_guard_and_bounds(self, synth):
        self.assertEqual(self.client.post(self.path,json={'text':'书'}).status_code,401)
        self.assertEqual(self.client.post(self.path,json={'text':'书'},
            headers={'X-Radar-Token':'fixture'}).status_code,403)
        for bad in ([],{}, {'text':' '},{'text':'声'*97},{'text':'书','speed':100}):
            self.assertEqual(self.client.post(self.path,json=bad,headers=self.headers).status_code,400)
        synth.assert_not_called()

    @patch('radar.narration.synthesize',side_effect=[OSError(),b'RIFF'])
    def test_recover_and_no_cache(self, synth):
        def request():
            return self.client.post(self.path,json={'text':'一段话。','speed':1.2},headers=self.headers)
        self.assertEqual(request().status_code,503)
        response=request()
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.mimetype,'audio/wav')
        self.assertIn('no-store',response.headers['Cache-Control'])
        synth.assert_called_with('一段话。',1.2)
