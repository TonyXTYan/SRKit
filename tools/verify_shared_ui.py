#!/usr/bin/env python3
"""Verify the pinned, vendored public presentation core and complete native vendor tree offline."""
import hashlib
import json
import re
from pathlib import Path

ROOT=Path(__file__).resolve().parent.parent
UI=ROOT/'labs/shared-ui'
VENDOR=UI/'vendor'
def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def check():
    pin=(ROOT/'labs-shared.lock').read_text().strip()
    if not re.fullmatch(r'[0-9a-f]{40}',pin):
        raise ValueError('labs-shared.lock must identify one exact commit')
    core=json.loads((UI/'core-manifest.json').read_text())
    if core['release']!='presentation-core-v1' or len(core['files'])!=19:
        raise ValueError('Unrecognized shared core release')
    for name,digest in core['files'].items():
        if not re.fullmatch(r'[\w.-]+\.(?:mjs|css)',name) or sha(VENDOR/name)!=digest:
            raise ValueError('Core vendor mismatch: '+name)
    full=json.loads((UI/'vendor-sha256.json').read_text())['files']
    actual={str(p.relative_to(VENDOR)):sha(p) for p in VENDOR.rglob('*') if p.is_file()}
    if actual!=full:
        raise ValueError('Native presentation vendor integrity mismatch')
    print(f'Pinned common core {pin}: {len(core["files"])} exact files; {len(full)} native presentation files verified')
if __name__=='__main__':
    check()
