import cv2, numpy as np
from coins import *
D='../../testdata/photos/'
P={7:'PXL_20261204_181307993.jpg',9:'PXL_20261204_181310972.jpg',10:'PXL_20261204_181312339.jpg',11:'PXL_20261204_181314083.jpg'}
F=24/43.267*np.hypot(3072,4080)
def circle_r(P2):
    A=np.column_stack([2*P2,np.ones(len(P2))]); b=(P2**2).sum(1)
    c=np.linalg.lstsq(A,b,rcond=None)[0]; return np.sqrt(c[2]+c[0]**2+c[1]**2)
def plane_basis(n):
    a=np.cross(n,[1,0,0]); a/=np.linalg.norm(a); return a,np.cross(n,a)
allt,allf=[],[]
for k,f in P.items():
    im=cv2.imread(D+f); cam=Camera(im.shape[1],im.shape[0],F)
    coins=find_pennies(im); full=solve_plane(cam,coins)
    n=full['n']; print(f"photo {k}: tilt {full['tilt_deg']:.2f} deg, normal dir {np.degrees(np.arctan2(n[1],n[0])):.0f} deg, d {full['d']:.1f} mm")
    for i,c in enumerate(coins):
        rest=coins[:i]+coins[i+1:]
        pl=solve_plane(cam,rest)
        e=outward_half(cam,c)
        X=backproject(cam,e,pl['n'],pl['d']); a,b=plane_basis(pl['n'])
        r=circle_r(np.column_stack([X@a,X@b]))
        flat=2*c['r']*PENNY_D_MM/(2*np.mean([q['r'] for q in rest]))
        et=100*(2*r/PENNY_D_MM-1); ef=100*(flat/PENNY_D_MM-1)
        allt.append(et); allf.append(ef)
        print(f"   held-out penny {i}: predicted size error  tilt model {et:+.2f}%   flat model {ef:+.2f}%")
allt,allf=np.array(allt),np.array(allf)
print(f"ALL {len(allt)} held-out pennies: tilt model RMS {np.sqrt(np.mean(allt**2)):.2f}%  worst {np.abs(allt).max():.2f}%  | flat model RMS {np.sqrt(np.mean(allf**2)):.2f}%  worst {np.abs(allf).max():.2f}%")
