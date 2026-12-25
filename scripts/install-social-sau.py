#!/usr/bin/env python3
"""Install the pinned SAU connector into a new private directory. Never opens social accounts."""
import argparse
import ast
import hashlib
import os
from pathlib import Path
import shutil
import subprocess

PIN = 'ea113097bd14956975129f0008ecccd221d02218'
ROOT = Path(__file__).resolve().parents[1]
LOCKS = ROOT / 'integrations/social-auto-upload'

def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('destination', type=Path, help='New absolute private directory')
    args = parser.parse_args()
    dest = args.destination
    if not dest.is_absolute() or dest.exists() or dest.is_symlink():
        raise SystemExit('Provide a new absolute private directory; existing directories are never overwritten.')
    dest = dest.resolve()
    if dest == Path('/') or dest == ROOT / 'public' or ROOT / 'public' in dest.parents:
        raise SystemExit('Provide a new absolute directory outside public; existing directories are never overwritten.')
    for line in (LOCKS / 'SHA256SUMS').read_text().splitlines():
        digest, name = line.split()
        if name not in ('uv.lock','pyproject.toml') or hashlib.sha256((LOCKS/name).read_bytes()).hexdigest() != digest:
            raise SystemExit('Connector dependency lock checksum mismatch.')
    os.umask(0o077)
    dest.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
    run('git','clone','--no-checkout','https://github.com/dreammis/social-auto-upload.git',str(dest))
    run('git','checkout','--detach',PIN,cwd=dest)
    os.chmod(dest,0o700)
    for name in ('uv.lock','pyproject.toml'):
        shutil.copyfile(LOCKS/name,dest/name)
    shutil.copyfile(dest/'conf.example.py',dest/'conf.py')
    run('uv','sync','--frozen','--python','3.12','--no-dev',cwd=dest)
    python = str(dest/'.venv/bin/python')
    run(python,'-m','patchright','install','chromium',cwd=dest)
    run(python,'sau_cli.py','--help',cwd=dest)
    (dest/'SOURCE-PIN.txt').write_text('https://github.com/dreammis/social-auto-upload\n'+PIN+'\n')
    print('Connector installed. Configure SOCIAL_SAU_ROOT and a separate private SOCIAL_SAU_STATE_ROOT. Publishing remains disabled.')

if __name__ == '__main__':
    main()
