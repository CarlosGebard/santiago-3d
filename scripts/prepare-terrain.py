import math, json, urllib.request, subprocess, tempfile, concurrent.futures

# Genera public/geo/terrain.json desde los Terrain Tiles de AWS (Terrarium, SRTM)
# Grilla 385x385 (~110 m/celda) sobre el bbox de Santiago usado por la app.
z = 12
n = 2 ** z


def xy(lon, lat):
    return ((lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


west, south, east, north = -70.85, -33.65, -70.35, -33.20
x0, y0 = xy(west, north)
x1, y1 = xy(east, south)


def tile(t):
    x, y = t
    with tempfile.TemporaryDirectory() as d:
        p = d + '/tile.png'
        urllib.request.urlretrieve(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', p)
        subprocess.run(['gdal_translate', '-q', '-of', 'ENVI', '-co', 'INTERLEAVE=BSQ', p, d + '/tile.bin'], check=True)
        b = open(d + '/tile.bin', 'rb').read()
        return (x, y), b


coords = [(x, y) for x in range(int(x0), int(x1) + 1) for y in range(int(y0), int(y1) + 1)]
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
    tiles = dict(ex.map(tile, coords))

w = h = 385
values = []
for j in range(h):
    for i in range(w):
        lon = west + (east - west) * i / (w - 1)
        lat = north - (north - south) * j / (h - 1)
        x, y = xy(lon, lat)
        b = tiles[int(x), int(y)]
        k = int((y % 1) * 256) * 256 + int((x % 1) * 256)
        v = b[k] * 256 + b[65536 + k] + b[131072 + k] / 256 - 32768
        values.append(round(v))

json.dump(
    dict(
        west=west,
        south=south,
        east=east,
        north=north,
        width=w,
        height=h,
        values=values,
        source='AWS Terrain Tiles / Terrarium, elevation above sea level; approximate datum',
    ),
    open('public/geo/terrain.json', 'w'),
    separators=(',', ':'),
)
print('terrain', len(coords), 'tiles;', w, 'x', h, '; min/max', min(values), max(values))
