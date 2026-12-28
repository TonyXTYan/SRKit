"""Project current committed SRKit Markdown into the shared documentation shell.

Run from anywhere: python3 -I tools/build_docs_shared.py _site/docs
Requires Pandoc and the pinned Python dependency in tools/docs-pipeline.
Native Rust and JavaScript API trees are built separately by build_site.sh.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "tools/docs-pipeline"
KIT = "SRKit"
COMPILER_REVISION = "35975385c1c12a4c01c2fc4638b1da0c60c6327b"
sys.path.insert(0, str(VENDOR))

from pipeline import BuildError, build, get_profile  # noqa: E402
from validate import validate  # noqa: E402


def current_config():
    """Use the checked-out commit, never a stale preview pin or dirty content."""
    def git(*args):
        return subprocess.check_output(
            ["git", "-C", str(ROOT), *args], text=True,
            env={**os.environ, "GIT_NO_REPLACE_OBJECTS": "1", "GIT_TERMINAL_PROMPT": "0"}
        ).strip()

    if git("status", "--porcelain", "--untracked-files=no"):
        raise BuildError("Commit tracked source changes before generating documentation; "
                         "the documentation and site must describe the same revision.")
    revision = git("rev-parse", "--verify", "HEAD^{commit}")
    config = json.loads((VENDOR / "profiles.json").read_text())
    config["profiles"][KIT].update(revision=revision, branch_context="native committed source")
    get_profile(KIT, config)
    return config


def compiler_provenance(config):
    return dict(schema_version=1,
                compiler_repository="TonyXTYan/TonyXTYan.github.io",
                compiler_revision=COMPILER_REVISION,
                source_revision=config["profiles"][KIT]["revision"],
                kit=KIT)


def produce(dest: Path):
    dest = dest.resolve()
    if dest.name != "docs":
        raise BuildError("Documentation output must be a directory named docs")
    if dest.exists() and (not dest.is_dir() or any(dest.iterdir())):
        raise BuildError("Documentation output must be empty; refusing to replace native/API or existing files")
    config = current_config()
    # Compiler staging must be outside the source checkout; only the validated
    # docs subtree is installed in the requested generated site directory.
    with tempfile.TemporaryDirectory(prefix="kit-native-docs-") as temp:
        overlay = Path(temp) / KIT
        build(KIT, ROOT, overlay, config=config)
        validate(KIT, ROOT, overlay, config=config)
        metadata = overlay / "docs/compiler-provenance.json"
        metadata.write_text(json.dumps(compiler_provenance(config), sort_keys=True, indent=2) + "\n",
                            encoding="utf-8")
        dest.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".docs-install-", dir=dest.parent) as install:
            candidate = Path(install) / "docs"
            shutil.copytree(overlay / "docs", candidate)
            # Do not replace a nonempty directory even if another builder raced.
            candidate.rename(dest)
    print(f"Validated documentation at {dest}; native generation remains separate")


def check_native(site: Path):
    """After native builders, every explicitly delegated route must exist."""
    site = site.resolve()
    manifest = json.loads((site / "docs/agent-index.json").read_text())
    config = current_config()
    profile = get_profile(KIT, config)
    provenance = json.loads((site / "docs/compiler-provenance.json").read_text())
    if provenance != compiler_provenance(config):
        raise BuildError("Native documentation compiler/source provenance mismatch")
    if (manifest["revision"] != profile["revision"] or manifest["kit"] != KIT
            or manifest["preview_native_links"] or manifest["prefix"] != profile["published_prefix"]):
        raise BuildError("Documentation manifest does not identify this native committed site")
    allowed = set(profile["native_link_targets"])
    routes = {item["route"] for item in manifest["native_dependencies"]}
    if not routes <= allowed:
        raise BuildError("Unexpected delegated routes in native manifest")
    missing = sorted(route for route in routes if not (site / route).is_file())
    if missing:
        raise BuildError("Native site dependencies missing: " + ", ".join(missing))
    print(f"{len(routes)} delegated native routes exist")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path)
    parser.add_argument("--check-native", type=Path, metavar="SITE")
    args = parser.parse_args()
    if (args.output is None) == (args.check_native is None):
        parser.error("choose OUT/docs or --check-native SITE")
    try:
        if args.check_native:
            check_native(args.check_native)
        else:
            produce(args.output)
    except (BuildError, AssertionError, OSError, subprocess.CalledProcessError) as err:
        parser.exit(1, f"{KIT} documentation: {err}\n")


if __name__ == "__main__":
    main()
