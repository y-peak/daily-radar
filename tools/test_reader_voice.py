from unittest.mock import patch
import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from radar.web import create_app

class VoiceTest(unittest.TestCase):
    def test_voice(self):
        self.root=Path(self.enterContext(TemporaryDirectory()))
        with patch.dict('os.environ',RADAR_TOKEN='fixture'):
            c=create_app(self.root).test_client()
        h={'X-Radar-Token':'fixture','X-Reading':'1'}
        clip=b'0000ftypM4A test'
        def post(headers=h,data=clip,kind='audio/mp4'):
            return c.post('/api/reader-transcribe',headers=headers,data=data,content_type=kind)
        with patch('radar.reader_voice.transcribe',return_value='问一下') as run:
            self.assertEqual(post({}).status_code,401)
            self.assertEqual(post({'X-Radar-Token':'fixture'}).status_code,403)
            self.assertEqual(post(kind='text/plain').status_code,415)
            self.assertEqual(post(data=b'invalid').status_code,422)
            self.assertEqual(post(data=clip+b'0'*512000).status_code,413)
            run.assert_not_called()
            result=post()
            run.assert_called_once_with(clip)
            self.assertEqual(result.json,{'text':'问一下'})
            self.assertEqual(result.headers['Cache-Control'],'no-store')
            for failure,code in [(ConnectionError,503),(TimeoutError,504),(ValueError,422)]:
                run.side_effect=failure
                self.assertEqual(post().status_code,code)
