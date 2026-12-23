"""Condense daily adsb.lol readsb archives into public airline route samples.

Run from repository root after tools/data.py. Requires Python 3.9+, scipy and
orjson. Pass the split tar parts (.aa .ab) in order on standard input.
No aircraft registrations, identifiers or private flight paths are output.
"""
from collections import Counter
import gzip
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


def condense(trace, epoch):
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
    if len(path) < 15:
        return
    start, end = path[0], path[-1]
    duration = end[0] - start[0]
    if not 600 < duration < 72000:
        return
    a, b = airport(start), airport(end)
    if not a or not b or a == b:
        return
    km = dist(xyz(*start[1:3]), xyz(*end[1:3]))
    if km < 30 or km / duration < .055 or km / duration > .36:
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
    if len(track) >= 48:
        return [[call, a, b, start[0], duration], track]


def parse(blob):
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
    return [result for rows in legs if (result := condense(rows, record["timestamp"]))]


def blobs():
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|", bufsize=2**20) as tar:
        for i, entry in enumerate(tar):
            if entry.isfile() and "/traces/" in entry.name and entry.name.endswith(".json"):
                yield tar.extractfile(entry).read()
            if i % 20000 == 0:
                print(i, "entries read", file=sys.stderr)


def extract(target):
    records = []
    with Pool(5) as pool:
        for batch in pool.imap_unordered(parse, blobs(), chunksize=40):
            records.extend(batch)
    records.sort()
    if not records:
        raise ValueError("No matching traces")
    print("Found", len(records), "flights across", len(set((a, b) for (_, a, b, _, _), _ in records)), "pairs")
    target.write_bytes(gzip.compress(json.dumps(records), compresslevel=3, mtime=0))


def publish(paths):
    out = folder / "flights"
    out.mkdir(exist_ok=True)
    records = sorted(item for path in paths for item in json.loads(gzip.decompress(path.read_bytes())))
    print("Publishing", len(records), "flights across", len(set((a, b) for (_, a, b, _, _), _ in records)), "pairs")
    # Keep index separate so browsing flights requires only a small download.
    def write(name, rows):
        (out / (name+".bin")).write_bytes(gzip.compress(json.dumps(rows), compresslevel=8, mtime=0))
    write("index", [index for index, _ in records])
    for i in range(0, len(records), 512):
        write(str(i//512), [track for _, track in records[i:i+512]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--extract", type=Path, help="compact one tar stream")
    mode.add_argument("--publish", type=Path, nargs="+", help="combine extracted files")
    args = parser.parse_args()
    if args.extract:
        extract(args.extract)
    else:
        publish(args.publish)
