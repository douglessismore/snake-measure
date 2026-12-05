"""Penny detection with sub-pixel edges, and camera-tilt (ground plane) solve.

Geometry: pinhole camera at the origin looking down +Z. A pixel (x, y) maps to the
ray r = ((x-cx)/f, (y-cy)/f, 1). A plane n.X = d (n unit, pointing away from the
camera) is hit at X = d * r / (n.r).
"""
import numpy as np
import cv2
from scipy.ndimage import map_coordinates, gaussian_filter
from scipy.optimize import least_squares

PENNY_D_MM = 19.05
PENNY_R_MM = PENNY_D_MM / 2
PENNY_THICK_MM = 1.52


def greenness(img_bgr):
    """Share of green, G/(R+G+B): ~0.52 on the tray, ~0.30 on copper, ~0.33 on the snake.
    A shadow darkens the tray but leaves this share unchanged, so coin shadows
    (which fooled a brightness-based edge) become invisible."""
    f = img_bgr.astype(np.float32)
    return gaussian_filter(f[..., 1] / (f.sum(2) + 3.0), 1.0)


def coin_candidates(img_bgr):
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)
    m = (((h < 25) | (h > 160)) & (s > 60) & (v > 30)).astype(np.uint8) * 255
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((11, 11), np.uint8))
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        a = cv2.contourArea(c)
        if a < 8000 or a > 60000:
            continue
        circ = 4 * np.pi * a / cv2.arcLength(c, True) ** 2
        (x, y), r = cv2.minEnclosingCircle(c)
        out.append(dict(x=x, y=y, r=np.sqrt(a / np.pi), circ=circ, area_ratio=a / (np.pi * r * r)))
    return out


def subpixel_edges(gsig, coin, n_rays=360):
    """Cast rays from the coin centre; edge = steepest copper->green rise of G-R along each ray.

    Returns (points Nx2 in x,y, ray angles). Rays whose outside isn't clear tray
    (snake, another coin, shadowless glare) are dropped."""
    cx, cy, r0 = coin["x"], coin["y"], coin["r"]
    ang = np.linspace(0, 2 * np.pi, n_rays, endpoint=False)
    t = np.arange(0.6 * r0, 1.4 * r0, 0.25)
    xs = cx + np.outer(np.cos(ang), t)
    ys = cy + np.outer(np.sin(ang), t)
    prof = map_coordinates(gsig, [ys.ravel(), xs.ravel()], order=1).reshape(xs.shape)
    d = np.gradient(prof, axis=1)
    pts, keep_ang = [], []
    for i in range(n_rays):
        k = int(np.argmax(d[i]))
        if k < 2 or k > len(t) - 3:
            continue
        outside = prof[i, -8:].mean()
        inside = prof[i, :8].mean()
        # outside must look like tray (clearly green), inside like copper
        if outside < 0.44 or inside > 0.40:
            continue
        # parabola through the gradient peak for sub-sample position
        y0, y1, y2 = d[i, k - 1], d[i, k], d[i, k + 1]
        den = y0 - 2 * y1 + y2
        off = 0.5 * (y0 - y2) / den if den != 0 else 0.0
        tk = t[k] + off * (t[1] - t[0])
        pts.append((cx + tk * np.cos(ang[i]), cy + tk * np.sin(ang[i])))
        keep_ang.append(ang[i])
    return np.array(pts), np.array(keep_ang)


def find_pennies(img_bgr, gsig=None):
    """Return clean, unoccluded pennies with sub-pixel edge points."""
    if gsig is None:
        gsig = greenness(img_bgr)
    coins = []
    for c in coin_candidates(img_bgr):
        if c["circ"] < 0.75 or c["area_ratio"] < 0.8:
            continue  # overlapping pair, half-hidden coin, or snake head
        pts, ang = subpixel_edges(gsig, c)
        if len(pts) < 200:  # need most of the rim visible and bordered by tray
            continue
        c["edge"] = pts
        coins.append(c)
    return coins


# ---------------------------------------------------------------- plane geometry
class Camera:
    def __init__(self, w, h, f):
        self.w, self.h, self.f = w, h, f
        self.cx, self.cy = (w - 1) / 2, (h - 1) / 2

    def rays(self, xy):
        xy = np.atleast_2d(xy)
        return np.column_stack([(xy[:, 0] - self.cx) / self.f, (xy[:, 1] - self.cy) / self.f, np.ones(len(xy))])


def plane_normal(tx, ty):
    n = np.array([tx, ty, 1.0])
    return n / np.linalg.norm(n)


def backproject(cam, xy, n, d):
    r = cam.rays(xy)
    return r * (d / (r @ n))[:, None]


def outward_half(cam, coin):
    """Keep edge points on the side facing away from the image centre: there the
    rim seen is the coin's top face, not its side wall."""
    p = coin["edge"]
    rad = np.array([coin["x"] - cam.cx, coin["y"] - cam.cy])
    nrm = np.linalg.norm(rad)
    if nrm < 1e-6:
        return p
    rad /= nrm
    rel = p - [coin["x"], coin["y"]]
    rel /= np.linalg.norm(rel, axis=1)[:, None]
    return p[(rel @ rad) > -0.1]


def solve_plane(cam, coins, use_outward_half=True):
    """Fit the coin-top plane (tilt tx, ty and distance d) so that every penny's
    edge, back-projected onto it, is a circle of radius 9.525 mm."""
    edges = [outward_half(cam, c) if use_outward_half else c["edge"] for c in coins]
    r_mean = np.mean([c["r"] for c in coins])
    d0 = cam.f * PENNY_R_MM / r_mean
    x0 = [0.0, 0.0, d0] + sum(([c["x"], c["y"]] for c in coins), [])

    def resid(p):
        n = plane_normal(p[0], p[1])
        d = p[2]
        res = []
        for i, e in enumerate(edges):
            C = backproject(cam, [p[3 + 2 * i], p[4 + 2 * i]], n, d)[0]
            P = backproject(cam, e, n, d)
            res.append(np.linalg.norm(P - C, axis=1) - PENNY_R_MM)
        return np.concatenate(res)

    sol = least_squares(resid, x0, loss="soft_l1", f_scale=0.1, x_scale="jac")
    n = plane_normal(sol.x[0], sol.x[1])
    d = sol.x[2]
    res = resid(sol.x)
    per_coin = []
    k = 0
    for e in edges:
        per_coin.append(res[k:k + len(e)])
        k += len(e)
    tilt_deg = np.degrees(np.arccos(n[2]))
    return dict(n=n, d=d, tilt_deg=tilt_deg, rms_mm=np.sqrt(np.mean(res ** 2)),
                coin_radius_err_mm=[float(np.median(r)) for r in per_coin], sol=sol)
