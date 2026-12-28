"""Small local Git repositories exercise pinning without network or a Rust build."""
import subprocess
import tempfile
import unittest
from pathlib import Path

TOOL = Path(__file__).with_name("site_assets.py")


class Assets(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.repo = self.root / "assets"
        self.site = self.root / "out"
        self.tool = self.root / "tools" / TOOL.name
        self.tool.parent.mkdir()
        self.tool.write_bytes(TOOL.read_bytes())
        self.pin = self.root / "assets-only.lock"
        self.media = self.repo / "media"
        self.media.mkdir(parents=True)
        self.git("init", "-q")
        for name in ("intro.mp4", "intro.html", "intro.jpg", "intro.pdf", "intro.png",
                     "transcript.html", "licences.txt", "intro-live.jpg", "intro-live-source.md",
                     "intro-live-transcript.md", "intro-live-Navigator-LICENSE", "intro-live-SRKit-LICENSE"):
            (self.media / name).write_bytes(b"./intro.mp4")
        (self.media / "intro-live.html").write_bytes(b"physics-intro-command physics-intro-state")
        for stem in ("sr-cube-terrell", "sr-twins-simultaneity", "sr-sky-one-gravity"):
            for ext in (".mp4", ".webp"):
                (self.media / (stem + ext)).write_bytes(b"clip")
        (self.repo / "omitted").write_text("Outside media")
        self.commit()

    def git(self, *args):
        return subprocess.check_output(["git", "-c", "user.email=test@example.org", "-c", "user.name=Test",
                                        "-c", "commit.gpgsign=false", *args], cwd=self.repo)

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-qm", "Test media")
        self.pin.write_bytes(self.git("rev-parse", "HEAD"))

    def run_tool(self, *args, error=None):
        result = subprocess.run(["python3", "-I", self.tool, *args], capture_output=True, text=True)
        if error is None:
            self.assertEqual(0, result.returncode, result.stderr)
        else:
            self.assertNotEqual(0, result.returncode)
            self.assertIn(error, result.stderr)
        return result.stdout

    def test_pin(self):
        sha = self.pin.read_bytes()
        self.assertEqual(sha.decode(), self.run_tool("lock"))
        for invalid in (b"main", sha[:-3], sha + sha, b" " + sha, b"f" * 39 + b"g"):
            self.pin.write_bytes(invalid)
            self.run_tool("lock", error="full commit ID")

    def test_exact_revision_and_old_urls(self):
        pin = self.pin.read_bytes()
        (self.media / "intro.mp4").write_bytes(b"replacement")
        self.commit()
        self.pin.write_bytes(pin)
        self.run_tool("place", self.repo, self.site)
        self.assertFalse((self.site / "omitted").exists())
        self.assertEqual((self.site / "media/intro.mp4").read_bytes(), b"./intro.mp4")
        self.assertEqual((self.site / "clips/sr-cube-terrell.mp4").read_bytes(), b"clip")
        self.run_tool("place", self.repo, self.site, error="already has media/")
        page = self.site / "index.html"
        page.write_text('<video src="media/intro.mp4"></video>')
        self.run_tool("check", self.site)
        page.write_text('<script>let file = "media/missing.webm"</script>')
        self.run_tool("check", self.site, error="media/missing.webm")

    def test_link(self):
        (self.media / "bad").symlink_to("../omitted")
        self.commit()
        self.run_tool("place", self.repo, self.site, error="plain file")


if __name__ == "__main__":
    unittest.main()
