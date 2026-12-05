"""Snake outline, spine (centerline) tracing, and length in millimetres."""
import numpy as np
import cv2
from scipy import sparse
from scipy.sparse.csgraph import dijkstra
from scipy.ndimage import gaussian_filter1d, gaussian_filter, map_coordinates, binary_fill_holes
from skimage.morphology import skeletonize

from coins import coin_candidates, backproject, PENNY_THICK_MM


def snake_mask(img_bgr):
    f = img_bgr.astype(np.float32)
    ng = f[..., 1] / (f.sum(2) + 1)                          # share of green: tray ~0.52, snake ~0.33
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)
    pale = (v > 130) & (ng < 0.42)                           # her cream/white scales
    orange = (h < 25) & (s > 60) & (v > 90)                  # head pattern + dorsal stripe (and coins)
    m = (pale | orange).astype(np.uint8)                     # dark shadows fail both tests
    # remove round coins (only round blobs, so the orange head is never cut)
    for c in coin_candidates(img_bgr):
        if c["circ"] > 0.6 and c["area_ratio"] > 0.7:
            cv2.circle(m, (int(c["x"]), int(c["y"])), int(c["r"] * 1.12), 0, -1)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, 8)
    big = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    m = binary_fill_holes(lab == big)
    return m


def longest_skeleton_path(mask):
    sk = skeletonize(mask)
    ys, xs = np.nonzero(sk)
    idx = -np.ones(mask.shape, np.int64)
    idx[ys, xs] = np.arange(len(ys))
    rows, cols, w = [], [], []
    H, W = mask.shape
    for dy, dx in [(0, 1), (1, 0), (1, 1), (1, -1)]:
        y2, x2 = ys + dy, xs + dx
        ok = (y2 >= 0) & (y2 < H) & (x2 >= 0) & (x2 < W)
        j = np.full(len(ys), -1)
        j[ok] = idx[y2[ok], x2[ok]]
        ok = j >= 0
        rows.append(np.arange(len(ys))[ok]); cols.append(j[ok])
        w.append(np.full(ok.sum(), np.hypot(dy, dx)))
    rows, cols, w = map(np.concatenate, (rows, cols, w))
    G = sparse.coo_matrix((w, (rows, cols)), shape=(len(ys), len(ys))).tocsr()
    d0 = dijkstra(G, directed=False, indices=0)
    a = int(np.nanargmax(np.where(np.isinf(d0), -1, d0)))
    da, pred = dijkstra(G, directed=False, indices=a, return_predecessors=True)
    bnode = int(np.nanargmax(np.where(np.isinf(da), -1, da)))
    path = [bnode]
    while path[-1] != a:
        path.append(pred[path[-1]])
    path = np.array(path[::-1])
    return np.column_stack([xs[path], ys[path]]).astype(float)


def arclen(p):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])


def resample(p, step=1.0):
    s = arclen(p)
    t = np.arange(0, s[-1], step)
    return np.column_stack([np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])])


def extend_to_tip(p, dt, soft, trim=1.0):
    """Skeletons stop roughly one body-radius short of a rounded end. Trim the
    ragged last radius, take the direction of the body just before it, and walk
    outward until the (sub-pixel) outline is crossed."""
    s = arclen(p)
    end = p[-1]
    R = map_coordinates(dt, [[end[1]], [end[0]]], order=1)[0]
    R = max(R, 3.0)
    # radius a little way in from the end is a fairer measure of local body radius
    k_in = np.searchsorted(s, s[-1] - 2 * R)
    R = max(map_coordinates(dt, [[p[k_in, 1]], [p[k_in, 0]]], order=1)[0], 3.0)
    k_trim = np.searchsorted(s, s[-1] - trim * R)
    k_dir = np.searchsorted(s, s[-1] - (trim + 2) * R)
    k_trim = max(k_trim, 1); k_dir = min(max(k_dir, 0), k_trim - 1)
    base = p[k_trim]
    u = base - p[k_dir]
    u /= np.linalg.norm(u)
    t = np.arange(0, 6 * R + 50, 0.25)
    q = base + np.outer(t, u)
    val = map_coordinates(soft, [q[:, 1], q[:, 0]], order=1)
    out = np.nonzero(val < 0.5)[0]
    if len(out) == 0:
        return p, None
    i = out[0]
    if i == 0:
        tip = base
    else:  # linear interpolate the 0.5 crossing
        f = (val[i - 1] - 0.5) / (val[i - 1] - val[i])
        tip = q[i - 1] + f * (q[i] - q[i - 1])
    seg = base + np.outer(np.arange(0, np.linalg.norm(tip - base), 1.0), u)
    return np.vstack([p[:k_trim], seg, tip]), tip


def end_radius(p, dt, n=500):
    r = map_coordinates(dt, [p[:n, 1], p[:n, 0]], order=1)
    return np.percentile(r, 90)


def snout_tip(p, opened, soft_o, R):
    """p runs tail...head. Base = a point on the neck ~4 head-radii back from the
    end of the skeleton. The snout tip is the outline point farthest from that
    base in the forward direction (skeletons fork inside a wide head, so their
    ends can't be trusted). Returns the path with a straight base->tip head."""
    s = arclen(p)
    k_base = np.searchsorted(s, s[-1] - 4 * R)
    k_back = np.searchsorted(s, s[-1] - 7 * R)
    base = p[k_base]
    u = base - p[k_back]; u /= np.linalg.norm(u)
    cs, _ = cv2.findContours(opened, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    pts = max(cs, key=cv2.contourArea)[:, 0, :].astype(float)
    rel = pts - base
    dist = np.linalg.norm(rel, axis=1)
    ok = (dist < 8 * R) & ((rel @ u) > 0.5 * dist)          # within a 60 deg cone ahead
    far = pts[ok][np.argmax(dist[ok])]
    v = far - base; v /= np.linalg.norm(v)
    t = np.arange(0, np.linalg.norm(far - base) + 20, 0.25)  # refine to sub-pixel 0.5 crossing
    q = base + np.outer(t, v)
    val = map_coordinates(soft_o, [q[:, 1], q[:, 0]], order=1)
    i = np.nonzero(val < 0.5)[0][0]
    f = (val[i - 1] - 0.5) / (val[i - 1] - val[i])
    tip = q[i - 1] + f * (q[i] - q[i - 1])
    seg = base + np.outer(np.arange(0, np.linalg.norm(tip - base), 1.0), v)
    return np.vstack([p[:k_base], seg, tip]), tip


def trace_spine(mask, smooth_px=6.0, tongue_px=31):
    raw = longest_skeleton_path(mask)
    dt = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)
    soft = gaussian_filter(mask.astype(np.float32), 1.0)
    # head version of the outline with thin protrusions (a flicking tongue) removed
    opened = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN,
                              cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (tongue_px, tongue_px)))
    soft_o = gaussian_filter(opened.astype(np.float32), 1.0)

    p = resample(raw, 1.0)
    p = np.column_stack([gaussian_filter1d(p[:, 0], smooth_px, mode="nearest"),
                         gaussian_filter1d(p[:, 1], smooth_px, mode="nearest")])
    # head = the wide end
    if end_radius(p, dt) > end_radius(p[::-1], dt):
        p = p[::-1]                      # now: tail ... head
    R_head = end_radius(p[::-1], dt)
    p, head_tip = snout_tip(p, opened, soft_o, R_head)
    p, tail_tip = extend_to_tip(p[::-1], dt, soft, trim=1.0)       # tail is pointed
    p = resample(p, 1.0)                                            # head ... tail
    radius_px = map_coordinates(dt, [p[:, 1], p[:, 0]], order=1)
    return dict(raw=raw, spine=p, radius_px=radius_px, ends=(p[0], p[-1]), R_head=R_head)


def length_mm(cam, plane, spine, radius_px, height="round"):
    """3-D length of the spine. Coins' top faces define the fitted plane; the tray
    floor is one penny-thickness farther away; the spine sits one body-radius
    above the floor (round cross-section) when height == 'round'."""
    n, d_coin = plane["n"], plane["d"]
    d_tray = d_coin + PENNY_THICK_MM
    r = cam.rays(spine)
    h = np.zeros(len(spine))
    if height == "round":
        for _ in range(3):  # body radius in mm depends on its own height; iterate
            Z = (d_tray - h) / (r @ n)
            h = gaussian_filter1d(radius_px * Z / cam.f, 20, mode="nearest")
    X = r * ((d_tray - h) / (r @ n))[:, None]
    L = np.sum(np.linalg.norm(np.diff(X, axis=0), axis=1))
    return L, h

