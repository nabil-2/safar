"""Pack ETOPO 2022 surface heights as 3-arcminute bins for offline use."""
import gzip
from pathlib import Path
import numpy as np
from PIL import Image
from data import obtain, public

surface = obtain("surface.tif",
    "https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/"
    "60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif")
Image.MAX_IMAGE_PIXELS = 21600*10800
with Image.open(surface) as dem:
    assert dem.size == (21600, 10800) and dem.mode == "F"
    assert dem.tag_v2.get(33922)[3:5] == (-180, 90)
    z = np.asarray(dem)
    # Sea-surface approximation for bathymetry. Use a known point height,
    # detailed DEM, or manual input for below-sea-level land depressions.
    bins = np.maximum(0,z).reshape(3600,3,7200,3).mean(axis=(1,3))
    packed = np.round(np.sqrt(bins)*2.65).clip(0,255).astype('uint8')
    data = gzip.compress(packed.tobytes(), compresslevel=8, mtime=0)
    print("Maximum", bins.max(), "m,", len(data), "compressed bytes")
    (public/"surface.bin").write_bytes(data)
