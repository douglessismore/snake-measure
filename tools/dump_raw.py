"""Dump the test photos as raw RGB (decoded by OpenCV, exactly what the Python
reference measured) plus the Python reference numbers, for tools/golden-test.mjs."""
import sys, json, cv2, numpy as np
sys.path.insert(0, 'reference/python')
from coins import Camera, find_pennies, solve_plane
from spine import snake_mask, trace_spine, length_mm
D = 'testdata/photos/'
P = {7: 'PXL_20261204_181307993.jpg', 9: 'PXL_20261204_181310972.jpg', 10: 'PXL_20261204_181312339.jpg', 11: 'PXL_20261204_181314083.jpg'}
F = 24 / 43.267 * np.hypot(3072, 4080)
ref = {}
for k, f in P.items():
    im = cv2.imread(D + f)
    h, w = im.shape[:2]
    cv2.cvtColor(im, cv2.COLOR_BGR2RGB).tofile(f'testdata/raw/{k}.rgb')
    cam = Camera(w, h, F)
    coins = find_pennies(im); pl = solve_plane(cam, coins)
    sp = trace_spine(snake_mask(im))
    L, _ = length_mm(cam, pl, sp['spine'], sp['radius_px'])
    ref[k] = dict(file=f, w=w, h=h, lengthMM=float(L), nCoins=len(coins), tiltDeg=float(pl['tilt_deg']), d=float(pl['d']),
                  coins=[[float(c['x']), float(c['y']), float(c['r']), len(c['edge'])] for c in coins],
                  head=sp['spine'][0].tolist(), tail=sp['spine'][-1].tolist(), spinePx=float(np.sum(np.hypot(*np.diff(sp['spine'], axis=0).T))))
    print(k, ref[k]['lengthMM'], ref[k]['nCoins'])
json.dump(ref, open('testdata/raw/reference.json', 'w'), indent=1)
