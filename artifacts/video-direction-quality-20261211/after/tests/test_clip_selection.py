"""User scenario: selected segment must not leak into unrelated footage after its end."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from transcode_avconvert import transcode_real_clip

class ClipSelectionTests(unittest.TestCase):
    def test_real_ffmpeg_respects_end_and_keeps_output_duration(self):
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'red-then-blue.mp4'; output=Path(folder)/'selected.mp4'
            subprocess.run(['ffmpeg','-y','-v','error','-f','lavfi','-i','color=c=red:s=120x200:d=2:r=30',
                '-f','lavfi','-i','color=c=blue:s=120x200:d=2:r=30','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0',
                '-c:v','libx264','-pix_fmt','yuv420p',str(source)],check=True,capture_output=True)
            transcode_real_clip(source,output,1.5,2,1,is_hdr=False,source_duration_sec=.4)
            duration=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(output)]))
            self.assertAlmostEqual(duration,2,delta=.1)
            # At the end, red should be held instead of consuming the unselected blue region.
            pixel=subprocess.check_output(['ffmpeg','-v','error','-ss','1.8','-i',str(output),'-frames:v','1','-vf','scale=2:2','-pix_fmt','rgb24','-f','rawvideo','-'])
            self.assertGreater(pixel[0],pixel[2]+100)

if __name__=='__main__': unittest.main()
