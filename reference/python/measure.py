import cv2, numpy as np, json, time
from coins import *
from spine import *
D='../../testdata/photos/'
P={7:'PXL_20261204_181307993.jpg',9:'PXL_20261204_181310972.jpg',10:'PXL_20261204_181312339.jpg',11:'PXL_20261204_181314083.jpg'}
F=24/43.267*np.hypot(3072,4080)
IN=25.4
results={}
for k,f in P.items():
    t0=time.time()
    im=cv2.imread(D+f); cam=Camera(im.shape[1],im.shape[0],F)
    coins=find_pennies(im); pl=solve_plane(cam,coins)
    m=snake_mask(im); sp=trace_spine(m)
    # --- naive: one penny as ruler, raw pixel-step skeleton, no tips
    raw=sp['raw']; raw_px=np.sum(np.hypot(*np.diff(raw,axis=0).T))
    per_coin=[raw_px*PENNY_D_MM/(2*c['r']) for c in coins]
    # --- average penny, smooth curve + tips, flat (no tilt)
    spine=sp['spine']; s_px=arclen(spine)[-1]
    mean_scale=PENNY_D_MM/(2*np.mean([c['r'] for c in coins]))
    flat=s_px*mean_scale
    # --- tilt-corrected (on tray floor), then + body height
    tilt,_=length_mm(cam,pl,spine,sp['radius_px'],height=None)
    final,h=length_mm(cam,pl,spine,sp['radius_px'],height='round')
    results[k]=dict(coins=len(coins),tilt_deg=pl['tilt_deg'],cam_mm=pl['d'],rms=pl['rms_mm'],
        naive_min=min(per_coin),naive_max=max(per_coin),flat=flat,tilt=tilt,final=final,
        max_h=float(h.max()),raw_vs_smooth=raw_px/s_px)
    r=results[k]
    print(f"photo {k} ({time.time()-t0:.0f}s): naive {r['naive_min']/IN:.2f}-{r['naive_max']/IN:.2f} in | avg-penny flat {flat/IN:.2f} | +tilt {tilt/IN:.2f} | +height {final/IN:.2f} in ({final/10:.1f} cm) | body h max {r['max_h']:.1f}mm | raw/smooth px {r['raw_vs_smooth']:.3f}")
    # overlay
    out=im.copy()
    cv2.drawContours(out,cv2.findContours(m.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)[0],-1,(255,255,0),3)
    cv2.polylines(out,[spine.astype(np.int32).reshape(-1,1,2)],False,(0,0,255),6)
    for e in sp['ends']: cv2.circle(out,tuple(int(v) for v in e),14,(0,255,255),4)
    for c in coins: cv2.circle(out,(int(c['x']),int(c['y'])),int(c['r']),(255,0,255),4)
    cv2.putText(out,f"{final/IN:.2f} in",(60,200),cv2.FONT_HERSHEY_SIMPLEX,5,(255,255,255),10)
    cv2.imwrite(f'out_{k}.jpg',cv2.resize(out,None,fx=0.3,fy=0.3))
    np.save(f'spine_{k}.npy',spine)
json.dump(results,open('results.json','w'),indent=1)
