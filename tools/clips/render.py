#!/usr/bin/env python3
"""Draws the special-relativity clips on the SRKit landing page from the numbers `srkit-clips` writes.

Every physical number on screen comes from SRKit (src/main.rs). This script only draws: it projects directions,
turns a temperature into a colour and a brightness, and writes the frames to ffmpeg. Needs numpy, Pillow, ffmpeg.

    python3 -I render.py sky   DATA_DIR OUT_DIR
    python3 -I render.py twins DATA_DIR OUT_DIR
    python3 -I render.py cube  DATA_DIR OUT_DIR
"""
import json
import math
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 960, 540, 30
BG = (13, 15, 20)
TEXT = (230, 228, 220)
MUTED = (154, 154, 146)
ACCENT = (111, 176, 255)
WARM = (255, 143, 177)
LINE = (38, 44, 58)
FONT_PATHS = ["/usr/share/fonts/opentype/inter/Inter-Regular.otf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]


def font(size, bold=False):
    paths = (["/usr/share/fonts/opentype/inter/Inter-SemiBold.otf"] if bold else []) + FONT_PATHS
    for p in paths:
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default()


def encoder(path):
    """An ffmpeg process that takes raw RGB frames on stdin and writes a small H.264 mp4."""
    return subprocess.Popen(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
         "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p",
         "-tune", "animation", "-movflags", "+faststart", path],
        stdin=subprocess.PIPE)


def save_poster(img, path):
    img.save(path, quality=82, method=6)


# ---------------------------------------------------------------------------------------------------------------
# colour of a black body, CIE 1931 2° observer from the multi-lobe fit of Wyman, Sloan and Shirley (2013)

def _g(x, mu, s1, s2):
    return np.exp(-0.5 * ((x - mu) / np.where(x < mu, s1, s2)) ** 2)


LAM = np.arange(360.0, 831.0, 2.0)
XBAR = 1.056 * _g(LAM, 599.8, 37.9, 31.0) + 0.362 * _g(LAM, 442.0, 16.0, 26.7) - 0.065 * _g(LAM, 501.1, 20.4, 26.2)
YBAR = 0.821 * _g(LAM, 568.8, 46.9, 40.5) + 0.286 * _g(LAM, 530.9, 16.3, 31.1)
ZBAR = 1.217 * _g(LAM, 437.0, 11.8, 36.0) + 0.681 * _g(LAM, 459.0, 26.0, 13.8)
XYZ_TO_SRGB = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]])
LOGT = np.linspace(np.log(300.0), np.log(3e6), 2000)


def _planck_xyz(T):
    lam = LAM * 1e-9
    b = 1.0 / (lam ** 5 * np.expm1(np.minimum(0.0143877688 / (lam * T), 700.0)))
    return np.array([(b * XBAR).sum(), (b * YBAR).sum(), (b * ZBAR).sum()])


_TAB = np.array([_planck_xyz(math.exp(t)) for t in LOGT])
_Y = _TAB[:, 1]
_RGB = _TAB @ XYZ_TO_SRGB.T
_RGB = np.clip(_RGB, 0, None)
_RGB /= _RGB.max(axis=1, keepdims=True)


def blackbody(T):
    """For temperatures T (K): the luminance Y of a black-body surface (arbitrary units) and its linear sRGB
    colour scaled so the brightest channel is 1."""
    lt = np.clip(np.log(T), LOGT[0], LOGT[-1])
    idx = np.interp(lt, LOGT, np.arange(len(LOGT)))
    i0 = np.floor(idx).astype(int).clip(0, len(LOGT) - 2)
    f = (idx - i0)[..., None]
    rgb = _RGB[i0] * (1 - f) + _RGB[i0 + 1] * f
    y = np.exp(np.interp(lt, LOGT, np.log(np.maximum(_Y, 1e-300))))
    return y, rgb


def temperature_of_bv(bv):
    """Ballesteros (2012): effective temperature from the B-V colour."""
    bv = np.clip(bv, -0.4, 2.0)
    return 4600.0 * (1.0 / (0.92 * bv + 1.7) + 1.0 / (0.92 * bv + 0.62))


def to_srgb8(lin):
    lin = np.clip(lin, 0.0, 1.0)
    s = np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    return (s * 255 + 0.5).astype(np.uint8)


def splat(acc, xs, ys, rgb, amp, sigma):
    """Adds Gaussian stars into a float image `acc` (H, W, 3) at sub-pixel positions."""
    h, w, _ = acc.shape
    r = 4
    ix, iy = np.floor(xs).astype(int), np.floor(ys).astype(int)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            px, py = ix + dx, iy + dy
            ok = (px >= 0) & (px < w) & (py >= 0) & (py < h)
            if not ok.any():
                continue
            d2 = (px + 0.5 - xs) ** 2 + (py + 0.5 - ys) ** 2
            wgt = np.exp(-0.5 * d2 / sigma ** 2) / (2 * math.pi * sigma ** 2)
            val = (amp * wgt)[:, None] * rgb
            np.add.at(acc, (py[ok], px[ok]), val[ok])


# ---------------------------------------------------------------------------------------------------------------

def sky(data, out):
    raw = np.fromfile(f"{data}/sky.bin", dtype="<f4")
    frames, n = int(raw[0]), int(raw[1])
    meta = raw[2:2 + 2 * n].reshape(n, 2)
    vmag, bv = meta[:, 0].astype(float), meta[:, 1].astype(float)
    body = raw[2 + 2 * n:]
    per = 8 + 5 + 4 * n
    T0 = temperature_of_bv(bv)
    y0, _ = blackbody(T0)
    flux0 = 10 ** (-0.4 * vmag)

    S = 540                          # fisheye panel: forward hemisphere and a little more, equidistant
    RMAX = 100.0                     # degrees off the bow at the panel's edge
    cx = cy = S / 2
    rad = S / 2 - 14
    MW, MH = 400, 200                # all-sky map (Hammer), the bow at its centre
    mx0, my0 = S + 10, 286
    gain = 160.0                     # a V = 0 star at rest: amplitude for the splat
    enc = encoder(f"{out}/sr-sky-one-gravity.mp4")
    f_title, f_big, f_med, f_small = font(22, True), font(26, True), font(17), font(14)
    poster_at = int(frames * 0.62)
    checks = []
    for i in range(frames):
        if ONLY is not None and i not in ONLY:
            continue
        fr = body[i * per:(i + 1) * per]
        tau, t, x, phi, beta, gamma, d_ahead, d_behind = (float(v) for v in fr[:8])
        rings = fr[8:13].astype(float)
        st = fr[13:].reshape(n, 4).astype(float)
        fwd, right, up, D = st[:, 0], st[:, 1], st[:, 2], st[:, 3]
        if i in (0, frames // 3, poster_at, frames - 1):
            # an independent check of the numbers on screen: the closed forms in this script, not SRKit's
            b = math.tanh(phi)
            checks.append((tau, abs(b - beta), abs(1 / math.sqrt(1 - b * b) - gamma) / gamma,
                           abs(math.sqrt((1 + b) / (1 - b)) - d_ahead) / d_ahead,
                           abs(math.degrees(math.acos(b)) - rings[2])))
        # seen brightness in visible light: a black body at D T, its solid angle smaller by D²
        Tseen = T0 * D
        yseen, rgb = blackbody(Tseen)
        flux = flux0 * (yseen / y0) / D ** 2
        # fisheye
        theta = np.degrees(np.arccos(np.clip(fwd, -1, 1)))
        az = np.arctan2(up, right)
        r = theta / RMAX * rad
        xs, ys = cx + r * np.cos(az), cy - r * np.sin(az)
        vis = (theta <= RMAX) & (flux > 2e-5)
        acc = np.zeros((S, S, 3))
        amp_all = gain * flux
        amp = amp_all[vis]
        splat(acc, xs[vis], ys[vis], rgb[vis], amp, np.minimum(0.75 + 0.2 * np.log10(1 + amp), 1.4))
        lin = 1.0 - np.exp(-acc)
        panel = to_srgb8(lin + np.array(BG) / 255.0 * 0.0)
        img = Image.new("RGB", (W, H), BG)
        pimg = Image.fromarray(panel)
        # keep the dark background where there is no light
        bgarr = np.array(Image.new("RGB", (S, S), BG)).astype(float)
        comp = np.maximum(np.array(pimg).astype(float), bgarr)
        img.paste(Image.fromarray(comp.astype(np.uint8)), (0, 0))
        ImageDraw.Draw(img).ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=LINE, width=1)
        # inset: the 15° round the bow, magnified, once the sky has crowded in
        RIN, TIN = 84, 15.0
        if rings[2] < 45:
            ia = np.zeros((2 * RIN, 2 * RIN, 3))
            inn = (theta <= TIN) & (flux > 2e-5)
            ri = theta[inn] / TIN * (RIN - 4)
            splat(ia, RIN + ri * np.cos(az[inn]), RIN - ri * np.sin(az[inn]), rgb[inn], 0.6 * amp_all[inn],
                  np.minimum(0.75 + 0.2 * np.log10(1 + amp_all[inn]), 1.4))
            iarr = np.maximum(to_srgb8(1.0 - np.exp(-ia)).astype(float), np.array(BG, float))
            mask = Image.new("L", (2 * RIN, 2 * RIN), 0)
            ImageDraw.Draw(mask).ellipse([0, 0, 2 * RIN - 1, 2 * RIN - 1], fill=255)
            ix0, iy0 = S - 2 * RIN - 8, S - 2 * RIN - 8
            img.paste(Image.fromarray(iarr.astype(np.uint8)), (ix0, iy0), mask)
        dr = ImageDraw.Draw(img, "RGBA")
        if rings[2] < 45:
            dr.ellipse([ix0, iy0, ix0 + 2 * RIN, iy0 + 2 * RIN], outline=(120, 160, 220, 160), width=1)
            for deg, seen in zip((30, 60, 90, 120, 150), rings):
                if seen <= TIN:
                    rr = seen / TIN * (RIN - 4)
                    col = (255, 200, 80, 150) if deg == 90 else (120, 160, 220, 70)
                    dr.ellipse([ix0 + RIN - rr, iy0 + RIN - rr, ix0 + RIN + rr, iy0 + RIN + rr], outline=col, width=1)
            dr.text((ix0 - 2, iy0 - 18), f"inner {TIN:.0f}°, magnified", font=f_small, fill=MUTED)
        # the panel's rim and the rest-frame rings as the ship sees them
        for k, (deg, seen) in enumerate(zip((30, 60, 90, 120, 150), rings)):
            if seen <= RMAX:
                rr = seen / RMAX * rad
                col = (255, 200, 80, 150) if deg == 90 else (120, 160, 220, 70)
                dr.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=col, width=2 if deg == 90 else 1)
        dr.text((12, 10), "Looking ahead", font=f_small, fill=MUTED)
        dr.text((12, S - 26), f"edge of view: {RMAX:.0f}° off the bow", font=f_small, fill=MUTED)
        # right-hand panel: the numbers
        X = S + 16
        dr.text((X, 14), "The sky at one gravity", font=f_title, fill=TEXT)
        dr.text((X, 44), "towards the Galactic centre, from the Sun's rest frame", font=f_small, fill=MUTED)
        rows = [("ship clock τ", f"{tau:5.2f} yr"), ("Earth-frame time t", f"{t:5.2f} yr"),
                ("speed β", f"{beta:.4f}"), ("γ", f"{gamma:6.2f}"),
                ("Doppler ahead", f"×{d_ahead:.2f}"), ("Doppler behind", f"×{d_behind:.3f}")]
        yy = 74
        for k, (lab, val) in enumerate(rows):
            colx = X + (k % 2) * 200
            if k % 2 == 0 and k > 0:
                yy += 46
            dr.text((colx, yy), lab, font=f_small, fill=MUTED)
            dr.text((colx, yy + 16), val, font=f_med, fill=TEXT)
        yy += 52
        dr.text((X, yy), f"gold ring: stars 90° off the bow at rest, now seen at {rings[2]:5.1f}°",
                font=f_small, fill=(255, 200, 80))
        dr.text((X, yy + 18), "cos θ′ = β there; blue rings: 30°, 60°, 120°, 150°", font=f_small, fill=MUTED)
        # all-sky map, Hammer projection, bow at the centre
        lon = np.arctan2(right, fwd)
        lat = np.arcsin(np.clip(up, -1, 1))
        den = np.sqrt(1 + np.cos(lat) * np.cos(lon / 2))
        hx = 2 * math.sqrt(2) * np.cos(lat) * np.sin(lon / 2) / den
        hy = math.sqrt(2) * np.sin(lat) / den
        mxs = mx0 + MW / 2 + hx / (2 * math.sqrt(2)) * (MW / 2 - 2)
        mys = my0 + MH / 2 - hy / math.sqrt(2) * (MH / 2 - 2)
        macc = np.zeros((MH + 20, MW + 20, 3))
        mvis = flux > 1e-4
        mamp = 0.3 * gain * flux[mvis]
        splat(macc, mxs[mvis] - mx0 + 10, mys[mvis] - my0 + 10, rgb[mvis], mamp, 0.7)
        mimg = to_srgb8(1.0 - np.exp(-macc))
        marr = np.maximum(mimg.astype(float), np.array(BG, float))
        img.paste(Image.fromarray(marr.astype(np.uint8)), (mx0 - 10, my0 - 10))
        dr = ImageDraw.Draw(img, "RGBA")
        # map outline
        tt = np.linspace(-math.pi, math.pi, 200)
        ox = mx0 + MW / 2 + np.sin(tt / 2) * (MW / 2 - 2) * 1.0
        outline = [(mx0 + MW / 2 + (MW / 2 - 2) * math.sin(a), my0 + MH / 2 - (MH / 2 - 2) * math.cos(a))
                   for a in np.linspace(0, 2 * math.pi, 120)]
        dr.line(outline + [outline[0]], fill=LINE, width=1)
        del ox
        for deg, seen in zip((30, 60, 90, 120, 150), rings):
            th = math.radians(seen)
            pts = []
            for a in np.linspace(0, 2 * math.pi, 181):
                f_, rgt, u = math.cos(th), math.sin(th) * math.cos(a), math.sin(th) * math.sin(a)
                lo_, la_ = math.atan2(rgt, f_), math.asin(u)
                dd = math.sqrt(1 + math.cos(la_) * math.cos(lo_ / 2))
                pts.append((mx0 + MW / 2 + math.cos(la_) * math.sin(lo_ / 2) / dd * (MW / 2 - 2),
                            my0 + MH / 2 - math.sin(la_) / dd * (MH / 2 - 2)))
            col = (255, 200, 80, 150) if deg == 90 else (120, 160, 220, 70)
            # break the ring where it wraps round the back of the map
            seg = [pts[0]]
            for p, q in zip(pts, pts[1:]):
                if abs(q[0] - p[0]) > MW / 3:
                    if len(seg) > 1:
                        dr.line(seg, fill=col, width=1)
                    seg = [q]
                else:
                    seg.append(q)
            if len(seg) > 1:
                dr.line(seg, fill=col, width=1)
        dr.text((mx0, my0 - 26), "Whole sky, bow at the centre", font=f_small, fill=MUTED)
        dr.text((mx0, my0 + MH + 6),
                "Colour: each star's black body at D·T, seen in visible light.",
                font=f_small, fill=MUTED)
        dr.text((mx0, my0 + MH + 24), "Stars: 9,715 from SIMBAD. Numbers: SRKit.", font=f_small, fill=MUTED)
        if ONLY is not None:
            if i in ONLY:
                img.save(f"{out}/test-sky-{i}.png")
            continue
        enc.stdin.write(img.tobytes())
        if i == poster_at:
            save_poster(img, f"{out}/sr-sky-one-gravity.webp")
    enc.stdin.close()
    enc.wait()
    for c in checks:
        print("sky check tau %.3f: |beta - tanh phi| %.1e, gamma rel %.1e, D ahead rel %.1e, 90° ring %.1e deg" % c)


def twins(data, out):
    d = json.load(open(f"{data}/twins.json"))
    D, t_end, tau_end = d["d"], d["t_end"], d["tau_end"]
    path = np.array(d["path"])
    frames = d["frames"]
    # chart: equal scales, light at 45°
    T0, T1 = -0.3, 12.3
    X0, X1 = -1.2, 5.6
    top, bot = 30, H - 34
    k = (bot - top) / (T1 - T0)
    left = 70

    def P(t, x):
        return (left + (x - X0) * k, bot - (t - T0) * k)

    right_edge = P(0, X1)[0]
    enc = encoder(f"{out}/sr-twins-simultaneity.mp4")
    f_title, f_med, f_small, f_tiny = font(22, True), font(17), font(14), font(12)
    checks = []
    poster_at = int(len(frames) * 0.55)
    for i, fr in enumerate(frames):
        if ONLY is not None and i not in ONLY:
            continue
        tau, t, x, v, beta, gamma = fr["tau"], fr["t"], fr["x"], fr["v"], fr["beta"], fr["gamma"]
        home_now, home_seen, ship_seen_tau = fr["home_now"], fr["home_seen"], fr["ship_seen_tau"]
        # independent checks of what is printed: closed forms here, not SRKit
        checks.append(max(abs(home_now - (t - v * x)), abs(home_seen - (t - abs(x))),
                          abs(gamma - 1 / math.sqrt(1 - v * v)) / gamma))
        img = Image.new("RGB", (W * 2, H * 2), BG)   # drawn at twice the size, then reduced
        dr = ImageDraw.Draw(img, "RGBA")

        def Q(tt, xx):
            a, b = P(tt, xx)
            return (2 * a, 2 * b)

        # grid
        for yr in range(0, 13):
            dr.line([Q(yr, X0), Q(yr, X1)], fill=(38, 44, 58, 255), width=1)
            dr.text((Q(yr, X0)[0] - 52, Q(yr, X0)[1] - 14), f"{yr}", font=font(24), fill=MUTED)
        for xl in range(-1, 6):
            dr.line([Q(T0, xl), Q(T1, xl)], fill=(30, 35, 46, 255), width=1)
        # light cone of the launch and of the return
        dr.line([Q(0, 0), Q(X1, X1)], fill=(255, 220, 120, 60), width=2)
        # Earth and Proxima
        dr.line([Q(T0, 0), Q(T1, 0)], fill=(*ACCENT, 255), width=4)
        dr.line([Q(T0, D), Q(T1, D)], fill=(154, 154, 146, 140), width=2)
        # the ship's path so far, faint ahead
        pts = [Q(a, b) for a, b in path]
        dr.line(pts, fill=(255, 143, 177, 70), width=3)
        upto = [Q(a, b) for a, b in path if a <= t + 1e-9] + [Q(t, x)]
        if len(upto) > 1:
            dr.line(upto, fill=(*WARM, 255), width=5)
        for tk, tt, xx in d["ship_ticks"]:
            cx_, cy_ = Q(tt, xx)
            on = tk <= tau + 1e-9
            rr = 6 if tk == int(tk) else 4
            dr.ellipse([cx_ - rr, cy_ - rr, cx_ + rr, cy_ + rr], fill=(*WARM, 255 if on else 80))
            if tk == int(tk) and on:
                dr.text((cx_ + 10, cy_ - 14), f"{int(tk)}", font=font(22), fill=WARM)
        # Earth's year ticks
        for yr in range(0, 13):
            a, b = Q(yr, 0)
            dr.line([(a - 8, b), (a + 8, b)], fill=(*ACCENT, 255), width=3)
        # the light from Earth that reaches the ship now
        if x > 1e-9:
            dr.line([Q(home_seen, 0), Q(t, x)], fill=(255, 220, 120, 230), width=3)
            a, b = Q(home_seen, 0)
            dr.ellipse([a - 7, b - 7, a + 7, b + 7], outline=(255, 220, 120, 255), width=3)
        # the ship's line of simultaneity: t' constant, t - t_s = v (x - x_s)
        xa, xb = X0, X1
        dr.line([Q(t + v * (xa - x), xa), Q(t + v * (xb - x), xb)], fill=(143, 214, 148, 230), width=3)
        a, b = Q(home_now, 0)
        dr.ellipse([a - 8, b - 8, a + 8, b + 8], fill=(143, 214, 148, 255))
        a, b = Q(t, x)
        dr.ellipse([a - 10, b - 10, a + 10, b + 10], fill=(*WARM, 255), outline=(255, 255, 255, 255), width=2)
        # labels on the chart
        dr.text((Q(T1, 0)[0] + 12, Q(T1, 0)[1] + 30), "Earth", font=font(24), fill=ACCENT)
        dr.text((Q(T1, D)[0] - 100, Q(T1, D)[1] + 30), "Proxima", font=font(24), fill=MUTED)
        dr.text((Q(T0, X0)[0] - 56, Q(T1, X0)[1] - 38), "t (yr)", font=font(22), fill=MUTED)
        dr.text((Q(T0, 2.0)[0], Q(T0, 0)[1] + 12), "x (light-years)", font=font(22), fill=MUTED)
        img = img.resize((W, H), Image.LANCZOS)
        dr = ImageDraw.Draw(img, "RGBA")
        X = int(right_edge) + 36
        dr.text((X, 18), "The twin paradox, at one gravity", font=f_title, fill=TEXT)
        dr.text((X, 46), "Proxima Centauri and back: speed up, slow down, turn, return", font=f_small, fill=MUTED)
        rows = [
            (WARM, "Ship clock τ", f"{tau:5.2f} yr"),
            ((143, 214, 148), "Earth clock the ship calls 'now'", f"{home_now:5.2f} yr"),
            ((255, 220, 120), "Earth clock the ship sees", f"{home_seen:5.2f} yr"),
            (ACCENT, "Earth-frame time t", f"{t:5.2f} yr"),
        ]
        yy = 84
        barw = W - X - 30
        for col, lab, val in rows:
            dr.text((X, yy), lab, font=f_small, fill=MUTED)
            dr.text((X + barw - 70, yy - 2), val, font=f_med, fill=TEXT)
            num = float(val.split()[0])
            dr.rectangle([X, yy + 22, X + barw, yy + 30], fill=(21, 25, 34))
            dr.rectangle([X, yy + 22, X + barw * max(0.0, min(1.0, num / t_end)), yy + 30], fill=col)
            yy += 50
        yy += 4
        dr.text((X, yy), f"speed β {beta:.4f}    γ {gamma:.3f}    {'outbound' if v > 1e-12 else ('inbound' if v < -1e-12 else 'at rest')}",
                font=f_med, fill=TEXT)
        yy += 34
        notes = [
            "Green: the ship's line of 'now', the events its clocks call",
            "simultaneous. It tilts with the ship's velocity, so while the",
            "ship turns round far from home, Earth's 'now' races years ahead.",
            "Gold: the light from Earth reaching the ship. What the ship",
            "sees of Earth never runs backwards or jumps.",
            f"Home again: ship clock {tau_end:.2f} yr, Earth {t_end:.2f} yr.",
        ]
        for line in notes:
            dr.text((X, yy), line, font=f_small, fill=MUTED)
            yy += 19
        dr.text((X, H - 26), "Worldline, clocks and light-cone queries: SRKit.", font=f_tiny, fill=MUTED)
        if ONLY is not None:
            img.save(f"{out}/test-twins-{i}.png")
            continue
        enc.stdin.write(img.tobytes())
        if i == poster_at:
            save_poster(img, f"{out}/sr-twins-simultaneity.webp")
    enc.stdin.close()
    enc.wait()
    print("twins check: worst difference from the closed forms %.1e" % max(checks))


def cube(data, out):
    d = json.load(open(f"{data}/cube.json"))
    beta, gamma, y0, per, ne = d["beta"], d["gamma"], d["y0"], d["per"], d["edges"]
    frames = d["frames"]
    F = 400.0                         # pixels per radian of the panoramic (cylindrical) view
    cx, cy = W / 2, 236

    def proj(pts):
        p = np.asarray(pts)
        az = np.arctan2(p[:, 0], p[:, 1])
        el = p[:, 2] / np.hypot(p[:, 0], p[:, 1])
        return np.stack([cx + F * az, cy - F * el], axis=1)

    enc = encoder(f"{out}/sr-cube-terrell.mp4")
    f_title, f_med, f_small = font(22, True), font(17), font(14)
    _, dcol = blackbody(np.array([6500.0 * fr["D"] for fr in frames]))
    poster_at = None
    best = 1e9
    for i, fr in enumerate(frames):
        if abs(fr["centre_seen"][0]) < best:
            best, poster_at = abs(fr["centre_seen"][0]), i
    poster_at = max(0, poster_at - 12)
    checks = []
    for i, fr in enumerate(frames):
        if ONLY is not None and i not in ONLY:
            continue
        t, te = fr["t"], fr["emitted"]
        cs = fr["centre_seen"]
        # independent check: the seen centre is on the camera's past light cone, and the Doppler factor is
        # 1 / (gamma (1 - beta cos a)) with a the angle between the motion and the line from source to camera
        r = math.hypot(*cs)
        cos_a = -cs[0] / r
        checks.append(max(abs(t - te - r), abs(fr["D"] - 1 / (gamma * (1 - beta * cos_a))) / fr["D"]))
        big = Image.new("RGB", (W * 2, H * 2), BG)
        dr = ImageDraw.Draw(big, "RGBA")
        # horizon and bearing marks
        for deg in range(-60, 61, 15):
            x_ = 2 * (cx + F * math.radians(deg))
            dr.line([(x_, 2 * cy + 230), (x_, 2 * cy + 250)], fill=(60, 68, 86, 255), width=2)
            dr.text((x_ - 18, 2 * cy + 256), f"{deg}°", font=font(22), fill=MUTED)
        dr.line([(2 * (cx - F * 1.15), 2 * cy + 240), (2 * (cx + F * 1.15), 2 * cy + 240)], fill=(60, 68, 86, 255), width=2)
        now = proj(fr["now"]) * 2
        seen = proj(fr["seen"]) * 2
        col = tuple(int(v) for v in to_srgb8(dcol[i]))
        for e in range(ne):
            a = now[e * (per + 1):(e + 1) * (per + 1)]
            dr.line([tuple(p) for p in a], fill=(154, 154, 146, 110), width=2)
        for e in range(ne):
            a = seen[e * (per + 1):(e + 1) * (per + 1)]
            dr.line([tuple(p) for p in a], fill=col + (255,), width=5)
        img = big.resize((W, H), Image.LANCZOS)
        dr = ImageDraw.Draw(img, "RGBA")
        dr.text((16, 12), "A cube flying past", font=f_title, fill=TEXT)
        dr.text((16, 40), f"speed {beta:.1f} c, {y0:g} cube-widths away at closest approach; panoramic view, 130° wide",
                font=f_small, fill=MUTED)
        # top-down map, top right
        mx, my, mw, mh = W - 250, 14, 234, 118
        dr.rectangle([mx, my, mx + mw, my + mh], fill=(21, 25, 34), outline=LINE)
        sc = mw / 16.0

        def M(xx, yy):
            return (mx + mw / 2 + xx * sc, my + mh - 12 - yy * sc * 1.0)

        a = M(0, 0)
        dr.polygon([(a[0], a[1] - 6), (a[0] - 5, a[1] + 3), (a[0] + 5, a[1] + 3)], fill=ACCENT)
        dr.line([M(-8, y0), M(8, y0)], fill=(60, 68, 86), width=1)
        sx, sy = cs[0], cs[1]
        dr.line([M(0, 0), M(sx, sy)], fill=(255, 220, 120, 200), width=1)
        hx = 0.5 / gamma
        for (xx, colr, wdt) in ((fr["centre_now"], (154, 154, 146), 0.5 / gamma), (sx, col, 0.5 / gamma)):
            p0, p1 = M(xx - wdt, y0 - 0.5), M(xx + wdt, y0 + 0.5)
            dr.rectangle([p0[0], p1[1], p1[0], p0[1]], outline=colr, width=2)
        del hx
        dr.text((mx + 6, my + 4), "from above", font=f_small, fill=MUTED)
        dr.text((mx + 6, my + mh - 20), "coloured: where its light left", font=font(12), fill=col)
        dr.text((mx + mw - 64, my + 4), "grey: now", font=font(12), fill=MUTED)
        # numbers
        yy = H - 92
        dr.text((16, yy), f"camera clock {t:5.2f}    light left the cube {t - te:4.2f} earlier    "
                          f"Doppler ×{fr['D']:.2f}    γ {gamma:.3f}", font=f_med, fill=TEXT)
        dr.text((16, yy + 28), "Coloured: what the camera sees, each point placed where its light left it "
                               "(SRKit's past light-cone query).", font=f_small, fill=MUTED)
        dr.text((16, yy + 48), f"Grey: where the cube is at this instant in the camera's frame, {1 / gamma:.2f} long "
                               "(not visible). Seen: turned, and stretched while it comes.", font=f_small, fill=MUTED)
        dr.text((16, yy + 68), "Edge colour: a 6,500 K glow at the Doppler factor of the cube's centre.",
                font=f_small, fill=MUTED)
        if ONLY is not None:
            img.save(f"{out}/test-cube-{i}.png")
            continue
        enc.stdin.write(img.tobytes())
        if i == poster_at:
            save_poster(img, f"{out}/sr-cube-terrell.webp")
    enc.stdin.close()
    enc.wait()
    print("cube check: worst difference from the closed forms %.1e" % max(checks))


ONLY = None

if __name__ == "__main__":
    kind, data, out = sys.argv[1:4]
    if len(sys.argv) > 4:
        ONLY = set(int(v) for v in sys.argv[4].split(","))
    {"sky": sky, "twins": twins, "cube": cube}[kind](data, out)
