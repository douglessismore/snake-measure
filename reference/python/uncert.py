import cv2, numpy as np
from PIL import Image
from coins import *
from spine import *
D='../../testdata/photos/'
P={7:'PXL_20261204_181307993.jpg',9:'PXL_20261204_181310972.jpg',10:'PXL_20261204_181312339.jpg',11:'PXL_20261204_181314083.jpg'}
F0=24/43.267*np.hypot(3072,4080); IN=25.4
finals=[]
for k,f in P.items():
    sd=Image.open(D+f).getexif().get_ifd(0x8769).get(0x9206)
    im=cv2.imread(D+f); coins=find_pennies(im); sp=trace_spine(snake_mask(im))
    cam=Camera(im.shape[1],im.shape[0],F0); pl=solve_plane(cam,coins)
    L,_=length_mm(cam,pl,sp['spine'],sp['radius_px']); finals.append(L)
    jk=[length_mm(cam,solve_plane(cam,coins[:i]+coins[i+1:]),sp['spine'],sp['radius_px'])[0] for i in range(len(coins))]
    n=len(jk); jk_se=np.sqrt((n-1)/n*np.sum((np.array(jk)-np.mean(jk))**2))
    fs=[]
    for s in (0.95,1.05):
        c2=Camera(im.shape[1],im.shape[0],F0*s); fs.append(length_mm(c2,solve_plane(c2,coins),sp['spine'],sp['radius_px'])[0])
    flat_h,_=length_mm(cam,pl,sp['spine'],sp['radius_px']*0.7)   # flatter body: spine lower
    print(f"photo {k}: {L/IN:.2f} in | penny jackknife ±{jk_se/IN:.2f} in ({100*jk_se/L:.1f}%) | focal ±5%: {fs[0]/IN:.2f}/{fs[1]/IN:.2f} | flatter body: {flat_h/IN:.2f} | phone focus dist {float(sd)*1000:.0f} mm vs solved camera height {pl['d']:.0f} mm")
finals=np.array(finals)
print(f"MEAN {finals.mean()/IN:.2f} in ({finals.mean()/10:.1f} cm), spread across photos SD {finals.std(ddof=1)/IN:.2f} in, range {finals.min()/IN:.2f}-{finals.max()/IN:.2f}")
