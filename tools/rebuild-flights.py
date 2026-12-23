"""Reproduce the two optional flight collections from public data.

Run this manually in the repository root with a private scratch directory.
Existing repository data are sufficient for normal builds and offline tests.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile

MANIFEST = json.loads(Path('tools/flight-inputs.json').read_text())
ROUTES = 'a914e9a64f4881777fecaaa0e14657683ac0f255'
PY = sys.executable
ARCHIVE = [PY, 'tools/archive.py']
TIMES = [PY, 'tools/schedules.py']


def download(url, output, size=None, digest=None):
    print('Fetching', url.rsplit('/', 1)[-1], flush=True)
    subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '1800',
                    '-o', str(output), url], check=True)
    if size and output.stat().st_size != size:
        raise ValueError(f'Incomplete download from {url}')
    if digest:
        h = hashlib.sha256()
        with output.open('rb') as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b''):
                h.update(chunk)
        if 'sha256:' + h.hexdigest() != digest:
            raise ValueError(f'Checksum failed for {url}')


def tracks(work):
    url = 'https://github.com/adsblol/globe_history_2026/releases/download/'
    env = dict(os.environ, SAFAR_EXTRACT_SEED=secrets.token_hex(20))
    winter = []
    summer = []
    for tag, parts in sorted(MANIFEST['tracks'].items()):
        stage = tag.startswith('v2026.07.')
        output = work / (tag + '.gz')
        cmd = ARCHIVE + ['--stage' if stage else '--extract', output]
        with subprocess.Popen(cmd, stdin=subprocess.PIPE, env=env) as proc:
            for name, length, digest in parts:
                tmp = work / 'archive.part'
                download(url + tag + '/' + name, tmp, length, digest)
                with tmp.open('rb') as part:
                    shutil.copyfileobj(part, proc.stdin, length=1024 * 1024)
                tmp.unlink()
        if proc.returncode:
            raise RuntimeError(f'Could not extract {tag}')
        (summer if stage else winter).append(output)
    joined = work / 'july.gz'
    subprocess.run(ARCHIVE + ['--join', *summer, '--output', joined], check=True)
    subprocess.run(ARCHIVE + ['--publish', joined, '--output', 'public/data/flights/07'], check=True)
    subprocess.run(ARCHIVE + ['--publish', *winter], check=True)


def times(work):
    url = 'https://github.com/MrAirspace/aircraft-flight-schedules/releases/download/'
    for tag, parts in sorted(MANIFEST['times'].items()):
        for name, length, digest in parts:
            tmp = work / (name[:7] + '.parquet')
            download(url + tag + '/' + name, tmp, length, digest)
            subprocess.run(TIMES + ['--extract', tmp], check=True)
            tmp.unlink()
    download('https://codeload.github.com/vradarserver/standing-data/tar.gz/' + ROUTES,
             work / 'routes.tar.gz')
    subprocess.run(TIMES + ['--publish', work], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('collection', choices=['tracks', 'times'])
    parser.add_argument('scratch', type=Path)
    parser.add_argument('--size', action='store_true', help='show download bytes and exit')
    args = parser.parse_args()
    size = sum(p[1] for release in MANIFEST[args.collection].values() for p in release)
    print(f'{args.collection} release files total {size:,} bytes', flush=True)
    if not args.size:
        args.scratch.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=args.scratch, prefix='safar-') as name:
            (tracks if args.collection == 'tracks' else times)(Path(name))
