"""Condense daily adsb.lol readsb archives into public airline route samples.

Run from repository root after tools/data.py. Requires Python 3.9+, scipy and
orjson. Pass all split tar parts in order on standard input. For consecutive
dates use --stage and --join to recover overnight tracks. Intermediate
fragments belong in a private scratch directory. The published files contain
only airline callsigns, airports, times and paths.
"""
from collections import Counter
import gzip
import hashlib
import struct
import os
from functools import partial
from math import sin, cos, radians, dist
from multiprocessing import Pool
from pathlib import Path
import re
import argparse
import sys
import tarfile
import orjson as json
from scipy.spatial import cKDTree

folder = Path("public/data")
airlines = set(x[0] for x in json.loads(Path("src/data/airlines.json").read_bytes()).values())
airports = [row for row in json.loads((folder/"airports.json").read_bytes()) if row[0]]


def xyz(lat, lon):
    p, l = radians(lat), radians(lon)
    return (6371*cos(p)*cos(l), 6371*cos(p)*sin(l), 6371*sin(p))


tree = cKDTree([xyz(a[5], a[6]) for a in airports])


def airport(point):
    distance, i = tree.query(xyz(point[1], point[2]))
    if distance > 8 or abs(point[3] - (airports[i][7] or 0)) > 900:
        return None
    return airports[i][0]


def condense(trace, epoch, fragments=False):
    calls = Counter((p[8] or {}).get("flight", "").strip() for p in trace if p[8])
    calls.pop("", None)
    if not calls:
        return
    call = calls.most_common(1)[0][0]
    if (call[:3] not in airlines or not re.fullmatch(r"[A-Z]{3}\d[A-Z0-9]{0,4}", call)
            or calls[call] < sum(calls.values())*.70):
        return
    path = []
    correction = 0
    for p in trace:
        t = round(p[0] + epoch)
        if p[8] and 935 < (p[8].get("nav_qnh") or 0) < 1070:
            correction = (p[8]["nav_qnh"] - 1013.25) * 8.3
        if not isinstance(p[3], (float, int)) or not p[1] or not p[2]:
            continue
        alt = round(.3048 * p[3] + (0 if p[6] & 8 else correction))
        if not -500 <= alt <= 15700 or abs(p[1]) > 90 or abs(p[2]) > 180:
            continue
        if path:
            dt = t-path[-1][0]
            if dt < 1:
                continue
            if (abs(alt-path[-1][3]) > 32*dt+180 or
                    dist(xyz(*p[1:3]), xyz(*path[-1][1:3])) > .42*dt+1):
                continue
        path.append((t, p[1], p[2], alt))
    if len(path) < (6 if fragments else 15):
        return
    start, end = path[0], path[-1]
    duration = end[0] - start[0]
    if not (20 if fragments else 600) < duration < 72000:
        return
    a, b = airport(start), airport(end)
    if a and b:
        km = dist(xyz(*start[1:3]), xyz(*end[1:3]))
        if a == b or duration <= 600 or km < 30 or km / duration < .055 or km / duration > .36:
            return
    elif not fragments or (not a and start[3] < 1800) or (not b and end[3] < 1800):
        return
    # Retain actual observations, endpoints of long gaps and extra detail in
    # climb/descent. Negative time deltas start a new coverage segment.
    step = max(120, duration/50)
    track = []
    last = (start[0], 0, 0, 0)
    for i, p in enumerate(path):
        gap = i and p[0] - path[i-1][0] > 120
        if (i not in (0, len(path)-1) and not gap and path[i+1][0]-p[0] <= 120
                and p[0]-last[0] < step and abs(p[3]-last[3]) < 950):
            continue
        cur = (p[0], round(1000*p[1]), round(1000*p[2]), p[3])
        track.extend([(cur[0]-last[0])*(-1 if gap else 1), cur[1]-last[1],
                      cur[2]-last[2], cur[3]-last[3]])
        last = cur
    if len(track) >= (8 if fragments and not (a and b) else 48):
        return [[call, a, b, start[0], duration], track]


def parse(blob, seed=None):
    record = json.loads(gzip.decompress(blob))
    # Retain public airline services on common transport aircraft. Exclude
    # business aircraft even if an operator happens to have an IATA code.
    if record.get("dbFlags", 0) & 1 or not re.fullmatch(
            r"A(1[49][8]|2[02][01]|3[A-Z0-9]{2})|B7[A-Z0-9]{2}|E(1[79][05]|[79][5S][LWS]|29[05]|[79]5X|[79]0X)|"
            r"CRJ[12789X]|DH8[ABCD]|AT(4[2356]|7[2356])|SF34|SB20|F(70|100)|MD[89][0-9]|BCS[13]|SU95",
            record.get("t") or ""):
        return []
    legs, leg = [], []
    for p in record.get("trace", []):
        if p[6] & 2 or (p[3] == "ground" and leg and len(leg) > 10):
            if len(leg) > 15:
                legs.append(leg)
            leg = []
        if p[3] != "ground":
            leg.append(p)
    if leg:
        legs.append(leg)
    results = [v for rows in legs if (v := condense(rows, record["timestamp"], seed is not None))]
    if seed is None:
        return results
    address = record.get("icao") or ""
    key = None
    if re.fullmatch('[a-fA-F0-9]{6}', address) and address.lower() not in ('000000','ffffff'):
        # A temporary, per-run key allows joining overnight observations.
        # Only incomplete fragments need that key. Discard it on publication.
        key = hashlib.blake2b(address.lower().encode(), key=seed, digest_size=16).hexdigest()
    return [['' if item[0][1] and item[0][2] else key, item] for item in results
            if (item[0][1] and item[0][2]) or key]


def blobs():
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|", bufsize=2**20) as tar:
        for i, entry in enumerate(tar):
            if entry.isfile() and "/traces/" in entry.name and entry.name.endswith(".json"):
                yield tar.extractfile(entry).read()
            if i % 20000 == 0:
                print(i, "entries read", file=sys.stderr)


def extract(target, fragments=False):
    seed = os.environ.get('SAFAR_EXTRACT_SEED','').encode() if fragments else None
    if fragments and not 16 <= len(seed) <= 64:
        raise ValueError('Set SAFAR_EXTRACT_SEED to one private 16–64 byte random value for this run')
    records = []
    with Pool(5) as pool:
        for batch in pool.imap_unordered(partial(parse,seed=seed), blobs(), chunksize=40):
            records.extend(batch)
    if not records:
        raise ValueError("No matching traces")
    if fragments:
        records.sort(key=lambda r:(r[0],r[1][0][3]))
        print("Found",len(records),"complete or partial tracks")
    else:
        records.sort()
        print("Found", len(records), "flights across", len(set((a, b) for (_, a, b, _, _), _ in records)), "pairs")
    target.write_bytes(gzip.compress(json.dumps(records), compresslevel=3, mtime=0))


def endpoints(track):
    head, data = track
    a = data[1:4]
    b = [sum(data[i::4]) for i in [1,2,3]]
    return head[3],head[3]+head[4],a,b


def separation(a,b):
    return dist(xyz(a[0]/1000,a[1]/1000),xyz(b[0]/1000,b[1]/1000))


def join_fragments(left,right):
    """Test consecutive airborne fragments from the same transponder."""
    first, a = left
    second, b = right
    if first[0] != second[0] or first[2] or second[1] or not first[1]:
        return None
    dep, end, o, last = endpoints(left)
    start, arr, nxt, terminal = endpoints(right)
    gap = start - end
    duration = arr - dep
    if not 0 < gap <= 36000 or duration >= 72000 or first[1] == second[2]:
        return None
    km = separation(last,nxt)
    if (min(last[2],nxt[2]) < 1800 or abs(nxt[2]-last[2]) > 180+32*gap or
            km < .106*gap-10 or km > .375*gap+1):
        return None
    if second[2]:
        direct = separation(o,terminal)
        if duration < 600 or direct < 30 or not .055 <= direct/duration <= .36:
            return None
    # Shift the first absolute fix of the next trace into the difference
    # coordinate system of the first one. Flag the unobserved interval.
    jump = [-gap if gap > 120 else gap] + [nxt[i]-last[i] for i in range(3)]
    return [[first[0], first[1], second[2], dep, duration], a + jump + b[4:]]


def join(paths,target):
    pending = {}
    finished = []
    stitched = 0
    for path in sorted(paths):
        for key,track in json.loads(gzip.decompress(path.read_bytes())):
            if not key:
                finished.append(track)
                continue
            if track[0][1]:
                pending[key] = track
                continue
            prior = pending.pop(key,None)
            if prior is None:
                continue
            merged = join_fragments(prior,track)
            if not merged:
                continue
            if not merged[0][2]:
                pending[key] = merged
            elif len(merged[1]) >= 48:
                stitched += 1
                finished.append(merged)
    finished.sort()
    print(len(finished), "flights, including", stitched,"joined flights")
    target.write_bytes(gzip.compress(json.dumps(finished), compresslevel=3, mtime=0))


def encode_index(headers):
    # 8 byte callsign, two IATA codes, UTC seconds and duration in seconds.
    pack = struct.Struct('>8s3s3sII').pack
    data = bytearray(b'SFR1')
    for call, origin, destination, start, duration in headers:
        data.extend(pack(call.encode('ascii'), origin.encode('ascii'),
                         destination.encode('ascii'), start, duration))
    return gzip.compress(data, compresslevel=8, mtime=0)


def publish(paths,output=None):
    out = output or folder / "flights"
    out.mkdir(exist_ok=True,parents=True)
    records = sorted(item for path in paths for item in json.loads(gzip.decompress(path.read_bytes())))
    print("Publishing", len(records), "flights across", len(set((a, b) for (_, a, b, _, _), _ in records)), "pairs")
    # Keep index separate so browsing flights requires only a small download.
    def write(name, rows):
        (out / (name+".bin")).write_bytes(gzip.compress(json.dumps(rows), compresslevel=8, mtime=0))
    (out / 'index.bin').write_bytes(encode_index(index for index, _ in records))
    for i in range(0, len(records), 512):
        write(str(i//512), [track for _, track in records[i:i+512]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--extract", type=Path, help="compact one tar stream")
    mode.add_argument("--stage", type=Path, help="compact one day including partial flights, for --join")
    mode.add_argument("--join", type=Path, nargs="+", help="merge staged days in lexical order")
    mode.add_argument("--publish", type=Path, nargs="+", help="combine extracted files")
    parser.add_argument("--output",type=Path,help="target file for --join or directory for --publish")
    args = parser.parse_args()
    if args.extract:
        extract(args.extract)
    elif args.stage:
        extract(args.stage, True)
    elif args.join:
        if not args.output:
            parser.error("--join needs an output filename")
        join(args.join,args.output)
    else:
        publish(args.publish,args.output)
