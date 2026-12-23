"""Reduce Natural Earth lakes and rivers to canvas geometry."""
from pathlib import Path
import gzip
import json
import sys
import urllib.request


def shrink(v):
    if isinstance(v, list):
        return [shrink(x) for x in v]
    return round(v, 4)


def water(scratch):
    out = []
    for layer in ('lakes', 'rivers_lake_centerlines'):
        path = scratch / (layer + '.geo')
        if not path.exists():
            source = ('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/'
                      'geojson/ne_50m_' + layer + '.geojson')
            urllib.request.urlretrieve(source, path)
        for f in json.loads(path.read_text())['features']:
            geo = f['geometry']
            out.append({'type': 'Feature',
                        'properties': {'z': f['properties'].get('min_zoom') or 0},
                        'geometry': {'type': geo['type'], 'coordinates': shrink(geo['coordinates'])}})
    data = json.dumps({'type': 'FeatureCollection', 'features': out}, separators=(',', ':'))
    return gzip.compress(data.encode(), compresslevel=9, mtime=0)


if __name__ == '__main__':
    Path('public/data/water.bin').write_bytes(water(Path(sys.argv[1])))
