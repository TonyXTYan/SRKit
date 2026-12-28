"""Stage only the media/ tree at the exact assets-only.lock commit. See site/README.md."""
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Keep links from before the move to media/ working.
CLIPS = ("sr-cube-terrell", "sr-sky-one-gravity", "sr-twins-simultaneity")


def lock():
    raw = (ROOT / "assets-only.lock").read_bytes()
    if not re.fullmatch(rb"[0-9a-f]{40}\n?", raw):
        raise SystemExit("assets-only.lock must contain one full commit ID (40 lower-case hex digits)")
    return raw.decode("ascii").strip()


def place(repo, site):
    # Read the pinned Git objects. Ignore local file edits, links and any untracked files.
    pin = lock()
    git = ["git", "-C", str(repo), "--no-replace-objects"]
    if subprocess.run(git + ["cat-file", "-e", pin], stderr=subprocess.DEVNULL).returncode:
        if repo != ROOT:
            raise SystemExit(f"Missing pinned commit {pin} in {repo}")
        subprocess.run(git + ["fetch", "--no-tags", "--depth=1", "origin", pin], check=True)
    if subprocess.check_output(git + ["cat-file", "-t", pin]) != b"commit\n":
        raise SystemExit("assets-only.lock must identify a commit")
    entries = subprocess.check_output(git + ["ls-tree", "-rz", pin, "--", "media"])
    if not entries:
        raise SystemExit(f"No media/ tree in {pin}")
    if (site / "media").is_symlink() or (site / "media").exists():
        raise SystemExit("Build into a clean directory. The destination already has media/")
    if (site / "clips").is_symlink() or (site / "clips").exists():
        raise SystemExit("Build into a clean directory. The destination already has clips/")
    for entry in entries.rstrip(b"\0").split(b"\0"):
        info, name = entry.decode("utf-8").split("\t", 1)
        mode, kind, oid = info.split()
        if (mode, kind) != ("100644", "blob") or not re.fullmatch(r"media/[\w-][\w.-]*", name):
            raise SystemExit(f"Expected a plain file directly under media/, got {name!r}")
        dest = site / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open("xb") as output:
            subprocess.run(git + ["cat-file", "blob", oid], stdout=output, check=True)
    (site / "clips").mkdir()
    for stem in CLIPS:
        for ext in (".mp4", ".webp"):
            shutil.copyfile(site / "media" / (stem + ext), site / "clips" / (stem + ext))
    print(f"Placed media from {pin} and preserved the six original clips/ URLs.")


def check(site):
    # Include references assembled by the front page script as well as HTML attributes.
    html = (site / "index.html").read_text(encoding="utf-8")
    names = set(re.findall(r"\bmedia/[\w.-]+", html))
    names.update(("media/intro.mp4", "media/intro.jpg", "media/intro.html", "media/intro.pdf",
                  "media/intro.png", "media/transcript.html", "media/licences.txt",
                  "media/intro-live.html", "media/intro-live.jpg", "media/intro-live-source.md",
                  "media/intro-live-transcript.md", "media/intro-live-Navigator-LICENSE",
                  "media/intro-live-SRKit-LICENSE"))
    for stem in CLIPS:
        names.update(f"{folder}/{stem}.{ext}" for folder in ("clips", "media") for ext in ("mp4", "webp"))
    for name in sorted(names):
        path = site / name
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise SystemExit(f"Missing or empty site media file: {name}")
    if b"./intro.mp4" not in (site / "media/intro.html").read_bytes():
        raise SystemExit("The interactive player must refer to its adjacent intro.mp4")
    current=(site / "media/intro-live.html").read_bytes()
    if b"physics-intro-command" not in current or b"physics-intro-state" not in current or re.search(rb"<script[^>]+src=",current):
        raise SystemExit("Current live scene must contain the standalone playback protocol and no remote scripts")
    print(f"Checked {len(names)} site media files, including current standalone live introduction.")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["lock"]:
        print(lock())
    elif len(args) == 3 and args[0] == "place":
        place(Path(args[1]).resolve(), Path(args[2]))
    elif len(args) == 2 and args[0] == "check":
        check(Path(args[1]))
    else:
        raise SystemExit("usage: site_assets.py lock | place REPOSITORY SITE | check SITE")
