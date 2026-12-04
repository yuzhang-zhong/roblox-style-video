#!/usr/bin/env python3
"""
render_blender.py
Authentic Roblox R6/R15 True 3D Polygon Mesh Renderer for Blender 4.2+ / 5.3+.
Zero external Python packages required (uses Blender bpy, bmesh, mathutils, and bundled numpy).

Supports:
  --mode showcase --raw-dir <dir> [--res-scale 1.0]
  --spec <episode.json> --raw-dir <dir> --out-dir <dir> [--shots-only]
"""

import argparse
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector


# ---------------- Math & Coordinate Mapping ----------------
# Spec/SDF world space: +X right, +Y up, +Z toward camera
# Blender world space:  +X right, -Y toward camera, +Z up
def to_bl(x, y=0.0, z=0.0):
    if isinstance(x, (list, tuple)):
        x, y, z = float(x[0]), float(x[1]), float(x[2])
    return Vector((float(x), -float(z), float(y)))


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def mix(a, b, t):
    return a + (b - a) * t


def smoothstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0 + 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def srgb_to_linear_channel(c):
    c = clamp(c / 255.0, 0.0, 1.0)
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb_lin(col):
    return (
        srgb_to_linear_channel(col[0]),
        srgb_to_linear_channel(col[1]),
        srgb_to_linear_channel(col[2]),
        1.0,
    )


def scale_rgb(col, k):
    return [int(clamp(col[0] * k, 0, 255)), int(clamp(col[1] * k, 0, 255)), int(clamp(col[2] * k, 0, 255))]


# ---------------- Theme Presets (Synced with render_preview.mjs) ----------------
def get_cast_preset(theme="theo"):
    presets = {
        "noob": dict(
            skin=[245, 205, 48], top=[13, 105, 172], trim=[10, 82, 138], accent=[255, 255, 255],
            pants=[164, 189, 71], shoes=None, sleeves="none", outfitStyle="classic_noob",
            hairStyle="bald", hairColor=None, hat=None, details=[]
        ),
        "guest": dict(
            skin=[242, 243, 243], top=[28, 32, 42], trim=[18, 22, 30], accent=[239, 68, 68],
            pants=[24, 30, 40], shoes=[244, 247, 250], sleeves="long", outfitStyle="guest_jacket",
            hairStyle="bald", hairColor=None, hat="cap_red", details=["triangle", "cuffs"]
        ),
        "bacon": dict(
            skin=[232, 230, 224], top=[36, 38, 44], trim=[20, 118, 198], accent=[255, 255, 255],
            pants=[34, 40, 48], shoes=[28, 32, 38], sleeves="long", outfitStyle="bacon_moto",
            hairStyle="bacon", hairColor=[132, 70, 30], hat=None, details=["cuffs"]
        ),
        "builderman": dict(
            skin=[245, 205, 48], top=[245, 118, 24], trim=[194, 68, 16], accent=[255, 255, 255],
            pants=[34, 62, 128], shoes=[71, 85, 105], sleeves="long", outfitStyle="zip_hoodie",
            hairStyle="bald", hairColor=None, hat="hardhat_yellow", details=["hood", "kangaroo", "cuffs"]
        ),
        "obby": dict(
            skin=[245, 205, 48], top=[0, 162, 232], trim=[12, 74, 138], accent=[255, 255, 255],
            pants=[30, 41, 59], shoes=[248, 250, 252], sleeves="short", outfitStyle="jersey",
            hairStyle="bald", hairColor=None, hat="cap_red", details=["triangle", "speed_coil"]
        ),
        "y2k": dict(
            skin=[255, 218, 178], top=[240, 110, 178], trim=[214, 68, 142], accent=[255, 255, 255],
            pants=[118, 168, 236], shoes=[255, 255, 255], sleeves="long", outfitStyle="hoodie",
            hairStyle="pigtails", hairColor=[68, 36, 24], hat="crown", details=["hood", "kangaroo", "heart"]
        ),
        "chef": dict(
            skin=[252, 212, 168], top=[252, 250, 242], trim=[196, 112, 32], accent=[51, 65, 85],
            pants=[58, 70, 88], shoes=[248, 250, 252], sleeves="long", outfitStyle="chef",
            hairStyle="bald", hairColor=None, hat="toque_white", details=["cuffs"]
        ),
        "base-gray": dict(
            skin=[203, 213, 225], top=[148, 163, 184], trim=[100, 116, 139], accent=[226, 232, 240],
            pants=[100, 116, 139], shoes=None, sleeves="none", outfitStyle="plain",
            hairStyle="bald", hairColor=None, hat=None, details=[]
        ),
        "police": dict(
            skin=[252, 212, 168], top=[30, 56, 128], trim=[18, 32, 78], accent=[250, 204, 21],
            pants=[24, 34, 68], shoes=[20, 26, 38], sleeves="long", outfitStyle="police",
            hairStyle="bald", hairColor=None, hat="cap_navy", details=["cuffs", "star_gold"]
        ),
        "zombie": dict(
            skin=[116, 166, 98], top=[105, 64, 40], trim=[78, 46, 28], accent=[132, 204, 22],
            pants=[51, 65, 85], shoes=None, sleeves="none", outfitStyle="zombie",
            hairStyle="bald", hairColor=None, hat=None, details=[]
        ),
        "clerk": dict(
            skin=[252, 212, 168], top=[16, 168, 118], trim=[10, 128, 88], accent=[255, 255, 255],
            pants=[30, 41, 59], shoes=[248, 250, 252], sleeves="short", outfitStyle="jersey",
            hairStyle="bald", hairColor=None, hat="cap_red", details=["triangle"]
        ),
        "commuter": dict(
            skin=[253, 224, 152], top=[240, 136, 174], trim=[208, 96, 140], accent=[255, 255, 255],
            pants=[236, 241, 248], shoes=[56, 189, 248], sleeves="long", outfitStyle="hoodie",
            hairStyle="messy", hairColor=[88, 48, 36], hat=None, details=["hood", "kangaroo", "cuffs", "triangle"]
        ),
    }
    default = dict(
        skin=[252, 212, 168], top=[52, 148, 238], trim=[34, 114, 198], accent=[255, 255, 255],
        pants=[42, 52, 68], shoes=[246, 249, 252], sleeves="long", outfitStyle="hoodie",
        hairStyle="messy", hairColor=[108, 52, 24], hat=None, details=["hood", "kangaroo", "cuffs", "moon"]
    )
    return dict(presets.get(theme, default))


def map_archetype_to_theme(arch="", explicit=""):
    if explicit:
        return explicit
    a = (arch or "").lower()
    if "noob" in a:
        return "noob"
    if "guest" in a:
        return "guest"
    if "bacon" in a:
        return "bacon"
    if "builder" in a:
        return "builderman"
    if "obby" in a:
        return "obby"
    if "y2k" in a or "street" in a:
        return "y2k"
    if "chef" in a:
        return "chef"
    if "police" in a:
        return "police"
    if "zombie" in a:
        return "zombie"
    if "chibi" in a or "plush" in a or "commut" in a:
        return "commuter"
    return "theo"


# ---------------- Vectorized NumPy Texture Generators (512x512) ----------------
_IMG_CACHE = {}


def numpy_to_blender_image(name, rgba_u8):
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    h, w, _ = rgba_u8.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    # Blender expects bottom-to-top float32 RGBA in [0, 1]
    arr = np.ascontiguousarray(rgba_u8[::-1, :, :], dtype=np.float32) / 255.0
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def sd_seg_2d_np(px, py, ax, ay, bx, by):
    pax = px - ax
    pay = py - ay
    bax = bx - ax
    bay = by - ay
    h = np.clip((pax * bax + pay * bay) / (bax * bax + bay * bay + 1e-8), 0.0, 1.0)
    return np.hypot(pax - bax * h, pay - bay * h)


def generate_face_decal_image(expression="smile", gaze_x=0.0, gaze_y=0.0, brows="", size=512):
    key = f"face_{expression}_{round(gaze_x, 2)}_{round(gaze_y, 2)}_{brows}"
    if key in _IMG_CACHE and _IMG_CACHE[key].name in bpy.data.images:
        return _IMG_CACHE[key]

    # UV grid: u in [-1, 1] left->right, v in [-1, 1] bottom->top (image row 0 = top -> v=+1)
    xs = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    ys = np.linspace(1.0, -1.0, size, dtype=np.float32)
    U, V = np.meshgrid(xs, ys)

    canvas = np.zeros((size, size, 4), dtype=np.float32)
    aa = 0.012

    def paint(sd, rgb, alpha=1.0):
        cov = np.clip(0.5 - sd / aa, 0.0, 1.0) * alpha
        mask = cov > 0.002
        if not np.any(mask):
            return
        src_a = cov[mask]
        dst_a = canvas[mask, 3]
        out_a = src_a + dst_a * (1.0 - src_a)
        safe_a = np.maximum(out_a, 1e-6)
        for c in range(3):
            canvas[mask, c] = (rgb[c] * src_a + canvas[mask, c] * dst_a * (1.0 - src_a)) / safe_a
        canvas[mask, 3] = out_a

    def seg(ax, ay, bx, by, r, rgb=(4.0, 5.0, 7.0), alpha=1.0):
        paint(sd_seg_2d_np(U, V, ax, ay, bx, by) - r, rgb, alpha)

    def ellipse_sd(px, py, rx, ry):
        return (np.hypot(px / rx, py / ry) - 1.0) * min(rx, ry)

    ink = (4.0, 5.0, 7.0)
    white = (255.0, 255.0, 255.0)
    silver = (192.0, 200.0, 212.0)
    tear_main = (18.0, 158.0, 255.0)
    tear_glow = (165.0, 236.0, 255.0)

    gx = clamp(float(gaze_x), -1.0, 1.0)
    gy = clamp(float(gaze_y), -1.0, 1.0)
    bm = str(brows or "").lower()

    def draw_custom_brows(eye_x=0.22, base_y=0.58):
        if not bm or bm == "none":
            return False
        if bm in ("left-up-right-down", "asymmetrical"):
            seg(-eye_x - 0.11, base_y + 0.02, -eye_x + 0.095, base_y + 0.08, 0.022)
            seg(eye_x - 0.095, base_y - 0.03, eye_x + 0.115, base_y + 0.015, 0.022)
        elif bm == "right-up-left-down":
            seg(-eye_x - 0.115, base_y + 0.015, -eye_x + 0.095, base_y - 0.03, 0.022)
            seg(eye_x - 0.095, base_y + 0.08, eye_x + 0.11, base_y + 0.02, 0.022)
        elif bm == "furrowed":
            seg(-eye_x - 0.11, base_y + 0.045, -eye_x + 0.10, base_y - 0.055, 0.026)
            seg(eye_x - 0.10, base_y - 0.055, eye_x + 0.11, base_y + 0.045, 0.026)
        elif bm == "worried":
            seg(-eye_x - 0.11, base_y - 0.035, -eye_x + 0.095, base_y + 0.065, 0.022)
            seg(eye_x - 0.095, base_y + 0.065, eye_x + 0.11, base_y - 0.035, 0.022)
        elif bm == "raised":
            for s in (-1.0, 1.0):
                bx = U - s * eye_x
                arch = base_y + 0.05 - bx * bx * 3.0
                paint(np.maximum(np.abs(V - arch) - 0.020, np.abs(bx) - 0.11), ink, 1.0)
        elif bm == "flat":
            seg(-eye_x - 0.11, base_y, -eye_x + 0.11, base_y, 0.022)
            seg(eye_x - 0.11, base_y, eye_x + 0.11, base_y, 0.022)
        return True

    # Exact official Roblox head.mesh orthographic front planar UV coordinates:
    # u = x / R in [-0.707, +0.707], v = z / R in [-1.0, +1.0].
    # Coordinates below match the measured proportions of classic Roblox 2D face decals on head.mesh.
    if expression == "man_face":
        # Classic Man Face: wide expressive flat brows + realistic eye sockets + smirk + right dimple
        for s in (-1.0, 1.0):
            seg(s * 0.11, 0.395, s * 0.42, 0.430, 0.030)
            seg(s * 0.42, 0.430, s * 0.58, 0.370, 0.022)
            seg(s * 0.13, 0.320, s * 0.44, 0.340, 0.010)
            ex = (U - s * 0.345) * s
            ey = V - 0.215
            top_y = 0.062 - ex * ex * 0.95 - np.where(ex > 0.0, ex * 0.07, 0.0)
            bot_y = -0.056 + ex * ex * 0.55
            d_eye = np.maximum(np.maximum(ey - top_y, bot_y - ey), np.abs(ex) - 0.175)
            paint(d_eye - 0.017, ink, 1.0)
            paint(d_eye, white, 1.0)
            paint(np.maximum(np.abs(ey - top_y) - 0.020, np.abs(ex) - 0.188), ink, 1.0)
            px = (U - s * 0.345) - gx * 0.055
            py = ey - gy * 0.018 - 0.002
            paint(np.maximum(d_eye, ellipse_sd(px, py, 0.058, 0.056)), ink, 1.0)
            paint(np.maximum(d_eye, ellipse_sd(px + 0.018, py - 0.016, 0.016, 0.016)), white, 0.92)
        u_m = np.clip(U, -0.34, 0.36)
        m_y = -0.420 + np.maximum(0.0, u_m + 0.12) ** 2 * 0.48
        paint(np.hypot(U - u_m, V - m_y) - 0.022, ink, 1.0)
        seg(-0.345, -0.460, -0.340, -0.380, 0.017)
        dim_t = np.clip((V + 0.51) / 0.36, 0.0, 1.0)
        dim_x = 0.42 + dim_t * 0.14 + dim_t * dim_t * 0.02
        dim_y = -0.51 + dim_t * 0.36
        paint(np.hypot(U - dim_x, V - dim_y) - 0.014, ink, 0.92)

    elif expression == "chill":
        # Classic Chill: flat-top half-lidded D-eyes at v=[+0.33,+0.45] + wide smooth thick crescent smile at v=[-0.57,-0.29]
        for s in (-1.0, 1.0):
            ex = U - (s * 0.175 + gx * 0.045)
            ey = V - (0.425 + gy * 0.025)
            d_half = np.maximum(ellipse_sd(ex, ey, 0.072, 0.095), ey - 0.020)
            d_lid = sd_seg_2d_np(ex, ey, -0.082, 0.020, 0.082, 0.020) - 0.016
            paint(np.minimum(d_half, d_lid), ink, 1.0)
        draw_custom_brows(0.185, 0.56)
        u_c = np.clip(U, -0.38, 0.38)
        t_c = u_c / 0.38
        top_arc = -0.455 + t_c * t_c * 0.175
        bot_arc = -0.570 + t_c * t_c * 0.290
        paint(np.maximum(np.maximum(V - top_arc, bot_arc - V), np.abs(U) - 0.385), ink, 1.0)

    elif expression == "smirk":
        # Classic Check It: close-set slanted smug eyes + cocked brows + asymmetric high-right sweeping smirk
        for s in (-1.0, 1.0):
            ex = U - (s * 0.165 + gx * 0.045)
            ey = V - (0.375 + gy * 0.025)
            ang = s * 0.44
            rx = math.cos(ang) * ex - math.sin(ang) * ey
            ry = math.sin(ang) * ex + math.cos(ang) * ey
            paint(ellipse_sd(rx, ry, 0.056, 0.092), ink, 1.0)
        if not draw_custom_brows(0.18, 0.57):
            bl = U + 0.185
            paint(np.maximum(np.abs(V - (0.515 - bl * bl * 4.2)) - 0.022, np.abs(bl) - 0.110), ink, 1.0)
            br = U - 0.185
            paint(np.maximum(np.abs(V - (0.575 + br * 0.20 - br * br * 3.0)) - 0.024, np.abs(br) - 0.135), ink, 1.0)
        u_c = np.clip(U, -0.37, 0.39)
        t_c = (u_c - 0.02) / 0.38
        lift = u_c * 0.28
        top_arc = -0.385 + lift + t_c * t_c * 0.180
        bot_arc = -0.485 + lift + t_c * t_c * 0.280
        u_bound = np.where(U < -0.375, -0.375 - U, U - 0.395)
        paint(np.maximum(np.maximum(V - top_arc, bot_arc - V), u_bound), ink, 1.0)

    elif expression == "grin":
        # Classic Winning Smile: tall wide-set oval eyes with white gleams + small curved brows + crisp white toothy grin
        for s in (-1.0, 1.0):
            ex = U - (s * 0.315 + gx * 0.048)
            ey = V - (0.285 + gy * 0.026)
            paint(ellipse_sd(ex, ey, 0.102, 0.182), ink, 1.0)
            paint(ellipse_sd(ex, ey, 0.090, 0.168), white, 1.0)
            paint(ellipse_sd(ex, ey - 0.008, 0.076, 0.148), ink, 1.0)
            paint(ellipse_sd(ex + 0.024, ey - 0.062, 0.020, 0.036), white, 0.96)
            if not bm or bm == "none":
                bx = U - s * 0.315
                paint(np.maximum(np.abs(V - (0.545 - bx * bx * 3.8)) - 0.020, np.abs(bx) - 0.105), ink, 1.0)
        draw_custom_brows(0.315, 0.56)
        u_g = np.clip(U, -0.425, 0.425)
        t_g = u_g / 0.425
        top_arc = -0.395 + t_g * t_g * 0.175
        bot_arc = -0.575 + t_g * t_g * 0.355
        d_grin = np.maximum(np.maximum(V - top_arc, bot_arc - V), np.abs(U) - 0.430)
        paint(d_grin - 0.022, ink, 1.0)
        paint(d_grin, white, 1.0)
        paint(np.maximum(d_grin, V - (bot_arc + 0.042)), silver, 0.72)

    elif expression == "deadpan":
        # Classic Stare: identical tall close-set vertical black ovals + thick crisp horizontal bar mouth
        for s in (-1.0, 1.0):
            ex = U - (s * 0.180 + gx * 0.065)
            ey = V - (0.415 + gy * 0.032)
            paint(ellipse_sd(ex, ey, 0.068, 0.135), ink, 1.0)
            if math.hypot(gx, gy) > 0.15:
                paint(sd_seg_2d_np(U - s * 0.180, V - 0.525, -0.105, 0.0, 0.105, 0.0) - 0.020, ink, 1.0)
        draw_custom_brows(0.180, 0.58)
        u_s = np.clip(U, -0.385, 0.385)
        bar_hh = 0.044 + (np.abs(u_s) / 0.385) * 0.018
        paint(np.maximum(np.abs(V + 0.375) - bar_hh, np.abs(U) - 0.390), ink, 1.0)

    elif expression == "sleepy":
        # Expressive story.mp4 acting eyes: crisp white sclera + bold dark outline + shifting black pupil + tired lids
        for s in (-1.0, 1.0):
            ex_c = U - s * 0.225
            ey_c = V - 0.255
            d_sclera = ellipse_sd(ex_c, ey_c, 0.115, 0.145)
            lid_y = 0.090 - s * ex_c * 0.14
            d_open = np.maximum(d_sclera, ey_c - lid_y)
            paint(d_open - 0.022, ink, 1.0)
            paint(d_open, white, 1.0)
            paint(sd_seg_2d_np(ex_c, ey_c, -0.125, lid_y + s * 0.016, 0.125, lid_y - s * 0.016) - 0.022, ink, 1.0)
            px = ex_c - gx * 0.058
            py = ey_c - gy * 0.042 + 0.010
            paint(np.maximum(d_open, ellipse_sd(px, py, 0.054, 0.062)), ink, 1.0)
        draw_custom_brows(0.225, 0.48)
        u_e = np.clip(U, -0.175, 0.175)
        paint(np.hypot(U - u_e, V - (-0.310 - u_e * u_e * 1.1)) - 0.028, ink, 1.0)

    elif expression == "shocked":
        # Classic Shocked: tall vertical eyes + high arched worried brows + TALL vertical bell-arch mouth with white teeth bar
        for s in (-1.0, 1.0):
            ex = U - (s * 0.195 + gx * 0.052)
            ey = V - (0.345 + gy * 0.032)
            paint(ellipse_sd(ex, ey, 0.072, 0.142), ink, 1.0)
            lx = U - s * 0.195
            paint(np.maximum(np.abs(V - (0.160 + lx * lx * 3.8)) - 0.014, np.abs(lx) - 0.070), ink, 0.85)
            if not bm or bm == "none":
                paint(np.maximum(np.abs(V - (0.575 - lx * lx * 3.8)) - 0.024, np.abs(lx) - 0.098), ink, 1.0)
        draw_custom_brows(0.195, 0.58)
        my = V + 0.545
        d_bell = np.maximum(ellipse_sd(U, my, 0.255, 0.365), -my)
        paint(d_bell - 0.020, ink, 1.0)
        d_teeth = np.maximum(np.maximum(d_bell + 0.028, my - 0.080), 0.018 - my)
        paint(d_teeth, white, 1.0)

    elif expression == "tears":
        # Classic Crybaby: tilted sad eyes + worried brows + vertical bright cyan tear streams + thick solid black bean frown
        for s in (-1.0, 1.0):
            tx = U - s * (0.245 + np.sin(V * 16.0) * 0.018)
            y_box = np.maximum(V - 0.24, -0.08 - V)
            w_tear = 0.026 + (0.048 - 0.026) * np.clip((0.24 - V) / 0.32, 0.0, 1.0)
            paint(np.maximum(np.abs(tx) - w_tear, y_box), tear_main, 0.98)
            paint(np.maximum(np.abs(tx + s * 0.010) - w_tear * 0.36, y_box), tear_glow, 0.88)
            paint(ellipse_sd(U - s * 0.265, V + 0.14, 0.028, 0.045), tear_main, 0.96)
            ex = U - (s * 0.185 + gx * 0.040)
            ey = V - (0.370 + gy * 0.022)
            ang = -s * 0.16
            rx = math.cos(ang) * ex - math.sin(ang) * ey
            ry = math.sin(ang) * ex + math.cos(ang) * ey
            paint(ellipse_sd(rx, ry, 0.072, 0.140), ink, 1.0)
        if not draw_custom_brows(0.185, 0.57):
            seg(-0.310, 0.515, -0.105, 0.610, 0.024)
            seg(0.105, 0.610, 0.310, 0.515, 0.024)
        u_f = np.clip(U, -0.265, 0.265)
        f_y = -0.325 - u_f * u_f * 1.45
        paint(np.hypot(U - u_f, V - f_y) - 0.095, ink, 1.0)

    elif expression in ("angry", "slam"):
        # Classic Meanie: tight central V-furrow + flanking fierce dot-eyes + flat scowl with sharp triangular right snarl tooth
        if not draw_custom_brows(0.24, 0.56):
            seg(-0.145, 0.580, 0.0, 0.280, 0.044)
            seg(0.0, 0.280, 0.145, 0.580, 0.044)
        for s in (-1.0, 1.0):
            ex = U - (s * 0.255 + gx * 0.040)
            ey = V - (0.315 + gy * 0.022)
            paint(ellipse_sd(ex, ey, 0.090, 0.080), ink, 1.0)
        u_a = np.clip(U, -0.36, 0.36)
        paint(np.hypot(U - u_a, V - (-0.420 + np.cos(u_a * 3.5) * 0.018)) - 0.034, ink, 1.0)
        fang_top = -0.145 - np.abs(U - 0.255) * 2.25
        d_fang = np.maximum(np.maximum(V - fang_top, -0.430 - V), np.maximum(0.135 - U, U - 0.340))
        paint(d_fang - 0.026, ink, 1.0)
        paint(d_fang, white, 1.0)

    elif expression == "dizzy":
        # Classic Dizzy Face: TWO HUGE TOUCHING ROUND EYES AT CENTER (u=[-0.34,0] & [0,+0.31], v=[+0.26,+0.58]) + wavy bewildered mouth
        d_l = ellipse_sd(U + 0.175, V - 0.420, 0.165, 0.165)
        d_r = ellipse_sd(U - 0.155, V - 0.420, 0.155, 0.155)
        paint(np.minimum(d_l, d_r), ink, 1.0)
        paint(ellipse_sd(U + 0.125, V - 0.370, 0.046, 0.046), white, 1.0)
        paint(ellipse_sd(U - 0.120, V - 0.475, 0.042, 0.042), white, 1.0)
        draw_custom_brows(0.22, 0.62)
        u_d = np.clip(U, -0.36, 0.34)
        wv = -0.225 + np.sin(u_d * 9.2) * 0.036
        paint(np.hypot(U - u_d, V - wv) - 0.032, ink, 1.0)

    else:
        # Exact Classic Roblox Smile (`:)`): tall close-set vertical black ovals at u=±0.175, v=[+0.30,+0.55] + deep narrow U-smile u=[-0.38,+0.38], v=[-0.57,-0.21]
        for s in (-1.0, 1.0):
            ex = U - (s * 0.175 + gx * 0.050)
            ey = V - (0.420 + gy * 0.026)
            paint(ellipse_sd(ex, ey, 0.064, 0.128), ink, 1.0)
        draw_custom_brows(0.175, 0.58)
        u_s = np.clip(U, -0.375, 0.375)
        t_s = u_s / 0.375
        deep_u = -0.555 + np.power(np.abs(t_s), 2.15) * 0.345
        paint(np.hypot(U - u_s, V - deep_u) - 0.042, ink, 1.0)

    rgba_u8 = np.clip(canvas * np.array([1.0, 1.0, 1.0, 255.0], dtype=np.float32), 0, 255).astype(np.uint8)
    img = numpy_to_blender_image(key, rgba_u8)
    _IMG_CACHE[key] = img
    return img


def generate_torso_texture(theme_key, pal, size=512):
    # Layout: Left half u in [0, 0.5] = FRONT, Right half u in [0.5, 1.0] = BACK/SIDES
    key = f"torso_{theme_key}_{pal['top'][0]}_{pal['top'][1]}_{pal['top'][2]}"
    if key in _IMG_CACHE and _IMG_CACHE[key].name in bpy.data.images:
        return _IMG_CACHE[key]

    w, h = size * 2, size
    canvas = np.zeros((h, w, 4), dtype=np.uint8)
    canvas[:, :, :3] = np.array(pal["top"], dtype=np.uint8)
    canvas[:, :, 3] = 255

    style = pal.get("outfitStyle", "hoodie")
    if style in ("classic_noob", "plain"):
        img = numpy_to_blender_image(key, canvas)
        _IMG_CACHE[key] = img
        return img

    xs = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    ys = np.linspace(1.0, -1.0, size, dtype=np.float32)
    TX, TY = np.meshgrid(xs, ys)

    front = canvas[:, :size, :3].astype(np.float32)
    back = canvas[:, size:, :3].astype(np.float32)

    top_c = np.array(pal["top"], dtype=np.float32)
    trim_c = np.array(pal["trim"], dtype=np.float32)
    acc_c = np.array(pal["accent"], dtype=np.float32)
    skin_c = np.array(pal["skin"], dtype=np.float32)
    details = pal.get("details", [])

    # Soft cloth edge shade + bottom ribbed hem on both front & back
    for panel in (front, back):
        hem = TY < -0.78
        rib = np.where(np.sin(TX * 48.0) > 0, 0.90, 0.82)
        if style == "bacon_moto":
            panel[hem] = np.array([40.0, 42.0, 48.0])
        else:
            for c in range(3):
                panel[:, :, c] = np.where(hem, np.clip(trim_c[c] * rib, 0, 255), panel[:, :, c])
        side_sh = np.abs(TX) > 0.88
        panel[side_sh] *= 0.92

    # Curved top neckline on front
    neck_r = np.hypot(TX / 0.30, (TY - 1.04) / 0.18)
    neck_mask = (TY > 0.86) & (neck_r < 1.0)
    front[neck_mask] = skin_c if style == "bacon_moto" else trim_c * 0.84

    if style == "bacon_moto":
        # Authentic Roblox Bacon Hair shirt (144076358): sleek jet-charcoal open jacket + clean bright-blue inner tee + subtle center emblem (no noisy zipper dots!)
        tee_hw = np.where(TY > 0.55, 0.25 + (TY - 0.55) * 0.20, 0.25)
        in_tee = (np.abs(TX) < tee_hw) & (TY > -0.86)
        front[in_tee] = trim_c
        tee_neck = (TY > 0.84) & (np.abs(TX) < 0.22)
        front[tee_neck] = skin_c
        # Subtle dark geometric graphic badge on center of blue inner tee
        badge = (np.hypot(TX / 0.14, (TY - 0.08) / 0.16) < 1.0) & in_tee
        front[badge] = np.array([14.0, 56.0, 96.0])
        lapel = (np.abs(np.abs(TX) - tee_hw) < 0.048) & (TY > -0.86)
        front[lapel] = np.array([22.0, 24.0, 28.0])
        # Subtle lapel collar fold at top
        collar_l = (TY > 0.45) & (np.abs(np.abs(TX) - (tee_hw + 0.08)) < 0.06)
        front[collar_l] = np.array([28.0, 30.0, 36.0])
        pock = (TY > -0.60) & (TY < -0.52) & (np.abs(TX) > 0.44) & (np.abs(TX) < 0.80)
        front[pock] = np.array([24.0, 26.0, 32.0])
    elif style == "guest_jacket":
        front[(np.abs(TX) < 0.022) & (TY > -0.80)] = np.array([54.0, 62.0, 76.0])
        front[(np.abs(TX) > 0.80) & (np.abs(TX) < 0.88)] = np.array([226.0, 232.0, 240.0])
    elif style == "zip_hoodie":
        front[(np.abs(TX) < 0.025) & (TY > -0.82)] = np.array([52.0, 60.0, 74.0])
        kp = (TY > -0.74) & (TY < -0.26) & (np.abs(TX) < 0.62) & (np.abs(TX) > 0.06)
        kp_edge = kp & ((np.abs(TY + 0.26) < 0.032) | (np.abs(np.abs(TX) - 0.62) < 0.032))
        front[kp] = top_c * 0.93
        front[kp_edge] = trim_c * 0.82
    elif style == "hoodie":
        if "hood" in details and "heart" not in details:
            ds = (TY > 0.22) & (TY < 0.84) & (np.abs(np.abs(TX) - 0.19) < 0.028)
            front[ds] = acc_c
            front[ds & (TY < 0.30)] = np.array([180.0, 190.0, 204.0])
        if "kangaroo" in details:
            p_hw = 0.46 + np.clip((-0.26 - TY) * 0.42, 0.0, 0.16)
            kp = (TY > -0.76) & (TY < -0.26) & (np.abs(TX) < p_hw)
            kp_edge = kp & ((np.abs(TY + 0.26) < 0.032) | (np.abs(np.abs(TX) - p_hw) < 0.032))
            front[kp] = top_c * 0.92
            front[kp_edge] = trim_c * 0.82
    elif style == "jersey":
        v_depth = 0.99 - np.abs(TX) * 0.62
        front[(TY > 0.78) & (np.abs(TX) < 0.32) & (np.abs(TY - v_depth) < 0.045)] = acc_c
        front[np.abs(TX) > 0.86] = acc_c
        back[np.abs(TX) > 0.86] = acc_c
    elif style == "police":
        front[(np.abs(TX) < 0.075) & (TY > -0.42) & (TY < 0.84)] = np.array([16.0, 22.0, 36.0])
        pk = (TY > 0.20) & (TY < 0.48) & (np.abs(np.abs(TX) - 0.46) < 0.20)
        front[pk] = top_c * 0.86
        front[pk & (np.abs(TY - 0.44) < 0.04)] = np.array([18.0, 32.0, 74.0])
        belt = (TY < -0.64) & (TY > -0.88)
        front[belt] = np.array([18.0, 22.0, 30.0])
        front[belt & (np.abs(TX) < 0.14)] = np.array([226.0, 232.0, 240.0])
    elif style == "chef":
        front[TY < -0.22] = trim_c
        front[(TY < -0.22) & (TY > -0.34)] = trim_c * 0.84
        btn = (TY >= -0.22) & (np.abs(np.abs(TX) - 0.24) < 0.055) & (np.abs(((TY + 0.1) * 4.5) % 1.0 - 0.5) < 0.20)
        front[btn] = np.array([42.0, 50.0, 64.0])

    # Back hood seam
    if "hood" in details:
        bh = (TY > 0.36) & (np.abs(TX) < 0.58)
        bh_edge = bh & ((np.abs(TY - 0.36) < 0.04) | (np.abs(np.abs(TX) - 0.58) < 0.04))
        back[bh] = top_c * 0.94
        back[bh_edge] = trim_c * 0.82

    # Clean geometric chest emblems (original, trademark-free)
    if "triangle" in details:
        ty0 = 0.44 - TY
        tri = (ty0 >= 0.0) & (ty0 <= 0.46) & (np.abs(TX) <= ty0 * 0.58)
        front[tri] = np.array([248.0, 250.0, 252.0])
    if "star_gold" in details:
        sx = TX + 0.46
        sy = TY - 0.36
        star_r = 0.13 + 0.06 * np.cos(np.arctan2(sy, sx) * 5.0)
        front[np.hypot(sx, sy) < star_r] = np.array([250.0, 204.0, 21.0])
    if "heart" in details:
        hx = TX / 0.24
        hy = (TY - 0.18) / 0.24
        front[np.hypot(hx, hy - np.sqrt(np.abs(hx)) * 0.55) < 0.85] = np.array([255.0, 255.0, 255.0])
    if "moon" in details:
        d1 = np.hypot(TX + 0.44, TY - 0.34)
        d2 = np.hypot(TX + 0.36, TY - 0.38)
        front[(d1 < 0.18) & (d2 > 0.135)] = np.array([253.0, 224.0, 71.0])

    canvas[:, :size, :3] = np.clip(front, 0, 255).astype(np.uint8)
    canvas[:, size:, :3] = np.clip(back, 0, 255).astype(np.uint8)
    img = numpy_to_blender_image(key, canvas)
    _IMG_CACHE[key] = img
    return img


def generate_arm_texture(theme_key, pal, size=256):
    key = f"arm_{theme_key}_{pal['sleeves']}_{pal['top'][0]}"
    if key in _IMG_CACHE and _IMG_CACHE[key].name in bpy.data.images:
        return _IMG_CACHE[key]

    canvas = np.zeros((size, size, 4), dtype=np.uint8)
    canvas[:, :, 3] = 255
    xs = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    ys = np.linspace(0.34, -0.34, size, dtype=np.float32)
    AX, AY = np.meshgrid(xs, ys)

    col = np.zeros((size, size, 3), dtype=np.float32)
    skin_c = np.array(pal["skin"], dtype=np.float32)
    top_c = np.array(pal["top"], dtype=np.float32)
    trim_c = np.array(pal["trim"], dtype=np.float32)
    acc_c = np.array(pal["accent"], dtype=np.float32)

    if pal["sleeves"] == "none":
        col[:, :] = skin_c
    elif pal["sleeves"] == "short":
        col[:, :] = skin_c
        col[AY > 0.08] = top_c
        col[(AY > 0.08) & (AY < 0.125)] = trim_c * 0.88
        if pal.get("outfitStyle") == "jersey":
            col[(AY > 0.125) & (np.abs(AX) < 0.24)] = acc_c
    else:
        col[:, :] = top_c
        cuff_c = np.array([48.0, 48.0, 54.0]) if pal.get("outfitStyle") == "bacon_moto" else trim_c * 0.92
        col[AY < -0.145] = cuff_c
        col[AY < -0.205] = skin_c
        if pal.get("outfitStyle") == "guest_jacket":
            col[(AY > -0.145) & (np.abs(AX) < 0.18)] = np.array([226.0, 232.0, 240.0])

    canvas[:, :, :3] = np.clip(col, 0, 255).astype(np.uint8)
    img = numpy_to_blender_image(key, canvas)
    _IMG_CACHE[key] = img
    return img


def generate_leg_texture(theme_key, pal, size=256):
    # Left half = FRONT, Right half = SIDES/BACK
    key = f"leg_{theme_key}_{pal['pants'][0]}_{pal['shoes']}"
    if key in _IMG_CACHE and _IMG_CACHE[key].name in bpy.data.images:
        return _IMG_CACHE[key]

    w, h = size * 2, size
    canvas = np.zeros((h, w, 4), dtype=np.uint8)
    canvas[:, :, :3] = np.array(pal["pants"], dtype=np.uint8)
    canvas[:, :, 3] = 255

    if pal.get("outfitStyle") in ("classic_noob", "plain"):
        img = numpy_to_blender_image(key, canvas)
        _IMG_CACHE[key] = img
        return img

    xs = np.linspace(-0.17, 0.17, size, dtype=np.float32)
    ys = np.linspace(0.34, -0.34, size, dtype=np.float32)
    LX, LY = np.meshgrid(xs, ys)

    front = canvas[:, :size, :3].astype(np.float32)
    side = canvas[:, size:, :3].astype(np.float32)
    pants_c = np.array(pal["pants"], dtype=np.float32)

    for panel in (front, side):
        panel[LY > 0.285] = pants_c * 0.80
        panel[np.abs(LY + 0.02) < 0.018] *= 0.95
        if pal.get("shoes"):
            shoe_c = np.array(pal["shoes"], dtype=np.float32)
            panel[LY < -0.225] = shoe_c
            panel[LY < -0.285] = np.array([36.0, 42.0, 54.0])
            panel[LY < -0.302] = np.array([242.0, 245.0, 250.0])

    # Front pocket edge + sneaker laces
    front[(LY > 0.14) & (LY < 0.24) & (np.abs(LX) > 0.095)] = pants_c * 0.88
    if pal.get("shoes"):
        shoe_c = np.array(pal["shoes"], dtype=np.float32)
        tongue_m = (LY < -0.225) & (LY >= -0.285) & (np.abs(LX) < 0.055)
        laces = tongue_m & (np.floor((LY + 0.29) * 64.0) % 2 == 0)
        front[tongue_m] = shoe_c * 0.78
        front[laces] = np.array([240.0, 244.0, 248.0])

    canvas[:, :size, :3] = np.clip(front, 0, 255).astype(np.uint8)
    canvas[:, size:, :3] = np.clip(side, 0, 255).astype(np.uint8)
    img = numpy_to_blender_image(key, canvas)
    _IMG_CACHE[key] = img
    return img


# ---------------- Material Helpers (Authentic Roblox Studio SmoothPlastic + Crisp Joint AO!) ----------------
def _wire_ao_tint(nt, color_socket, bsdf_base_input, ao_dist=0.14, ao_strength=0.28):
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 8
    ao.inputs["Distance"].default_value = ao_dist
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 1.0
    mr.inputs["To Min"].default_value = 1.0 - ao_strength
    mr.inputs["To Max"].default_value = 1.0
    mr.clamp = True
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs[0].default_value = 1.0
    nt.links.new(ao.outputs["AO"], mr.inputs["Value"])
    nt.links.new(color_socket, mul.inputs[6])
    nt.links.new(mr.outputs["Result"], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf_base_input)


def make_smooth_plastic_mat(name, rgb, roughness=0.28, emission=0.0):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    col = rgb_lin(rgb)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.36
    if emission > 0.0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Base Color"].default_value = col
        bsdf.inputs["Emission Color"].default_value = col
        bsdf.inputs["Emission Strength"].default_value = emission
    else:
        rgb_node = nt.nodes.new("ShaderNodeRGB")
        rgb_node.outputs[0].default_value = col
        _wire_ao_tint(nt, rgb_node.outputs[0], bsdf.inputs["Base Color"], 0.15, 0.30)
    return mat


def make_textured_mat(name, img, roughness=0.32, extension="EXTEND"):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = extension
    _wire_ao_tint(nt, tex.outputs["Color"], bsdf.inputs["Base Color"], 0.15, 0.30)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.34
    return mat


def make_head_decal_mat(name, skin_rgb, face_img):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = face_img
    tex.extension = "CLIP"

    mix_node = nt.nodes.new("ShaderNodeMix")
    mix_node.data_type = "RGBA"
    mix_node.inputs[6].default_value = rgb_lin(skin_rgb)
    nt.links.new(tex.outputs["Alpha"], mix_node.inputs[0])
    nt.links.new(tex.outputs["Color"], mix_node.inputs[7])
    _wire_ao_tint(nt, mix_node.outputs[2], bsdf.inputs["Base Color"], 0.12, 0.22)

    bsdf.inputs["Roughness"].default_value = 0.28
    # Keep painted black decal ink crisp jet-black without milky specular glare!
    if "Specular IOR Level" in bsdf.inputs:
        spec_mix = nt.nodes.new("ShaderNodeMapRange")
        spec_mix.inputs["From Min"].default_value = 0.0
        spec_mix.inputs["From Max"].default_value = 1.0
        spec_mix.inputs["To Min"].default_value = 0.36
        spec_mix.inputs["To Max"].default_value = 0.08
        spec_mix.clamp = True
        nt.links.new(tex.outputs["Alpha"], spec_mix.inputs["Value"])
        nt.links.new(spec_mix.outputs["Result"], bsdf.inputs["Specular IOR Level"])
    return mat


# ---------------- True 3D Polygon Mesh Builders ----------------
def create_beveled_box_obj(name, size_xyz, bevel_w=0.0215, split_front_back_uv=False, mat=None, bevel_segs=1):
    # size_xyz in Blender axes (sx, sy, sz); front face is -Y in Blender
    # Official Roblox R6 torso/limb meshes use a 0.065-stud (=0.0221) single 45-deg chamfer!
    sx, sy, sz = size_xyz
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel_w > 0.0005:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel_w,
            offset_type="OFFSET",
            segments=bevel_segs,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )

    uv_layer = bm.loops.layers.uv.new("UVMap")
    hx, hy, hz = sx * 0.5 + 1e-6, sy * 0.5 + 1e-6, sz * 0.5 + 1e-6
    for f in bm.faces:
        n = f.normal
        # Front face in Blender faces -Y
        is_front = n.y < -0.5
        for loop in f.loops:
            co = loop.vert.co
            v_coord = clamp((co.z + hz) / (2.0 * hz), 0.006, 0.994)
            if abs(n.y) >= abs(n.x) and abs(n.y) >= abs(n.z):
                u_raw = (co.x + hx) / (2.0 * hx) if n.y < 0 else (-co.x + hx) / (2.0 * hx)
            elif abs(n.x) >= abs(n.z):
                u_raw = (co.y + hy) / (2.0 * hy)
            else:
                u_raw = (co.x + hx) / (2.0 * hx)
            u_raw = clamp(u_raw, 0.006, 0.994)
            if split_front_back_uv:
                u_coord = u_raw * 0.488 + 0.006 if is_front else 0.506 + u_raw * 0.488
            else:
                u_coord = u_raw
            loop[uv_layer].uv = (u_coord, v_coord)

    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = False
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def create_roblox_head_obj(name, ra=0.2125, h=0.2125, rb=0.10625, bulge=0.0, mat=None):
    """Exact procedural match to Roblox R6 SpecialMesh (MeshType=Head, Scale=1.25):
    1:1 rounded cylinder (2R x 2R = 1.25 x 1.25 studs) with exact quarter-circle fillet rb = R/2
    and front-quadrant (|azimuth| <= 45 deg) orthographic planar face-decal UV projection."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    segs_u = 36
    # Profile curve (r, z): flat bottom cap radius R/2 -> quarter-circle fillet rb=R/2 -> straight wall [-R/2,+R/2] -> top fillet -> flat top cap
    profile = [(0.0, -h)]
    r_flat = ra - rb
    for i in range(6):
        ang = -math.pi * 0.5 + (i / 5.0) * (math.pi * 0.5)
        r = r_flat + rb * math.cos(ang)
        z = -(h - rb) + rb * math.sin(ang)
        yn = clamp(z / h, -1.0, 1.0)
        profile.append((r + bulge * (1.0 - yn * yn), z))
    for i in range(1, 5):
        t = i / 5.0
        z = mix(-(h - rb), (h - rb), t)
        yn = clamp(z / h, -1.0, 1.0)
        profile.append((ra + bulge * (1.0 - yn * yn), z))
    for i in range(6):
        ang = (i / 5.0) * (math.pi * 0.5)
        r = r_flat + rb * math.cos(ang)
        z = (h - rb) + rb * math.sin(ang)
        yn = clamp(z / h, -1.0, 1.0)
        profile.append((r + bulge * (1.0 - yn * yn), z))
    profile.append((0.0, h))

    rings = []
    v_bot = bm.verts.new((0.0, 0.0, -h))
    v_top = bm.verts.new((0.0, 0.0, h))
    # Offset by +5 deg (pi/36) so vertical seams align exactly with ±45 deg just like official head.mesh!
    th_off = math.pi / segs_u
    for r, z in profile[1:-1]:
        ring = []
        for s in range(segs_u):
            th = (s / segs_u) * math.tau + th_off
            x = r * math.sin(th)
            y = -r * math.cos(th)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for s in range(segs_u):
        s2 = (s + 1) % segs_u
        bm.faces.new((v_bot, rings[0][s2], rings[0][s]))
    for ri in range(len(rings) - 1):
        for s in range(segs_u):
            s2 = (s + 1) % segs_u
            bm.faces.new((rings[ri][s], rings[ri][s2], rings[ri + 1][s2], rings[ri + 1][s]))
    for s in range(segs_u):
        s2 = (s + 1) % segs_u
        bm.faces.new((v_top, rings[-1][s], rings[-1][s2]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        fc = f.calc_center_median()
        # Exact official head.mesh front-quadrant orthographic planar UV projection (|azimuth| <= 45 deg, no seam smear!)
        is_front_quad = (fc.y < -0.02) and (abs(fc.x) < -fc.y * 1.02)
        for loop in f.loops:
            if is_front_quad:
                co = loop.vert.co
                u_tex = 0.5 + co.x / (2.0 * ra)
                v_tex = 0.5 + co.z / (2.0 * h)
                loop[uv_layer].uv = (u_tex, v_tex)
            else:
                loop[uv_layer].uv = (-1.0, -1.0)  # clipped outside [0, 1] -> pure skin

    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_hair_blade(bm, a_sdf, b_sdf, w1, w2, t1, t2, ref_sdf=(0, 0, 1)):
    """Add a true faceted diamond/hex-prism low-poly hair spike between SDF-space points a -> b."""
    a = to_bl(a_sdf)
    b = to_bl(b_sdf)
    ref = to_bl(ref_sdf)
    ba = b - a
    L = ba.length
    if L < 1e-5:
        return
    ax = ba / L
    side = ax.cross(ref)
    if side.length < 1e-4:
        side = ax.cross(Vector((1, 0, 0)))
    side.normalize()
    nrm = side.cross(ax).normalized()

    # 3 cross-sections: root (0%), mid-full (38%), sharp tip (100%)
    mid = a.lerp(b, 0.38) + nrm * (t1 * 0.35)
    wm = mix(w1, w2, 0.28) * 1.08
    tm = mix(t1, t2, 0.28) * 1.05

    def make_ring(center, hw, ht):
        return [
            bm.verts.new(center - side * hw),
            bm.verts.new(center + nrm * ht),
            bm.verts.new(center + side * hw),
            bm.verts.new(center - nrm * ht),
        ]

    r0 = make_ring(a, w1, t1)
    r1 = make_ring(mid, wm, tm)
    tip = bm.verts.new(b)

    bm.faces.new((r0[3], r0[2], r0[1], r0[0]))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
        bm.faces.new((r1[i], r1[j], tip))


def add_arched_hair_strip(bm, pts_sdf, widths, thicks, ref_sdf=(0, 0, 1)):
    """Swept multi-segment curved faceted ribbon strip (for authentic arched Pal Hair / Bacon strips!)."""
    pts = [to_bl(p) for p in pts_sdf]
    ref = to_bl(ref_sdf)
    rings = []
    n = len(pts)
    for idx in range(n):
        if idx == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif idx == n - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[idx + 1] - pts[idx - 1]).normalized()
        side = tan.cross(ref)
        if side.length < 1e-4:
            side = tan.cross(Vector((0, 0, 1)))
        side.normalize()
        nrm = side.cross(tan).normalized()
        hw, ht = widths[idx], thicks[idx]
        c = pts[idx]
        rings.append([
            bm.verts.new(c - side * hw),
            bm.verts.new(c + nrm * ht),
            bm.verts.new(c + side * hw),
            bm.verts.new(c - nrm * ht),
        ])
    bm.faces.new((rings[0][3], rings[0][2], rings[0][1], rings[0][0]))
    for ri in range(n - 1):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((rings[ri][i], rings[ri][j], rings[ri + 1][j], rings[ri + 1][i]))
    bm.faces.new((rings[-1][0], rings[-1][1], rings[-1][2], rings[-1][3]))


def create_hair_obj(name, style, hair_color):
    """Solid, cohesive, chunky low-poly Roblox UGC hair meshes (zero spider-leg gaps or bald eggs!)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    def add_chunk(pos_sdf, size_sdf, rot_xyz=(0.0, 0.0, 0.0), bevel_amt=0.016):
        b_tmp = bmesh.new()
        bmesh.ops.create_cube(b_tmp, size=1.0)
        # Convert SDF size (sx, sy_up, sz_front) -> Blender (sx, sz, sy)
        bmesh.ops.scale(b_tmp, vec=(size_sdf[0], size_sdf[2], size_sdf[1]), verts=b_tmp.verts)
        if bevel_amt > 0.001:
            bmesh.ops.bevel(b_tmp, geom=list(b_tmp.edges), offset=bevel_amt, offset_type="OFFSET", segments=2, profile=0.5, affect="EDGES", clamp_overlap=True)
        mat_r = Euler(rot_xyz, "XYZ").to_matrix().to_4x4()
        mat_t = Matrix.Translation(to_bl(pos_sdf))
        bmesh.ops.transform(b_tmp, matrix=mat_t @ mat_r, verts=b_tmp.verts)
        vmap = {}
        for v in b_tmp.verts:
            vmap[v.index] = bm.verts.new(v.co)
        for f in b_tmp.faces:
            try:
                bm.faces.new([vmap[v.index] for v in f.verts])
            except ValueError:
                pass
        b_tmp.free()

    # Solid, snug full-coverage Roblox hair crown covering the upper head + back of head (matches exact ra=0.2125, h=0.2125, rb=0.10625 head!)
    # Front hairline stops cleanly above classic Roblox eye height (v=+0.55 -> z=+0.117); back wraps smoothly down to nape!
    add_chunk((0.0, 0.184, -0.018), (0.448, 0.132, 0.442), (0.0, 0.0, 0.0), 0.048)
    add_chunk((0.0, 0.038, -0.145), (0.440, 0.300, 0.182), (0.0, 0.0, 0.0), 0.032)

    if style == "bacon":
        # Authentic Roblox Pal Hair ("Bacon Hair"): thick overlapping horizontal/diagonal sculpted bacon ridges
        # across the upper forehead, crown, and wrapping smoothly down the sides — zero bald gaps & never covers eyes!
        add_chunk((-0.115, 0.178, 0.138), (0.220, 0.095, 0.145), (0.14, 0.0, 0.16), 0.025)
        add_chunk((0.015, 0.192, 0.146), (0.215, 0.100, 0.155), (0.12, 0.0, -0.08), 0.025)
        add_chunk((0.125, 0.172, 0.132), (0.210, 0.092, 0.142), (0.14, 0.0, -0.18), 0.025)
        # Signature chunky swept-back Pal Hair ridges crowning the top
        add_chunk((-0.135, 0.250, -0.015), (0.165, 0.092, 0.355), (-0.18, 0.12, 0.12), 0.024)
        add_chunk((0.005, 0.264, -0.010), (0.175, 0.100, 0.375), (-0.16, 0.0, 0.0), 0.026)
        add_chunk((0.140, 0.248, -0.015), (0.165, 0.092, 0.355), (-0.18, -0.12, -0.12), 0.024)
        # Chunky side bacon locks framing left & right temples seamlessly from crown
        add_chunk((-0.220, 0.085, 0.005), (0.092, 0.245, 0.230), (0.0, -0.08, 0.0), 0.024)
        add_chunk((0.220, 0.085, 0.005), (0.092, 0.245, 0.230), (0.0, 0.08, 0.0), 0.024)
    elif style == "pigtails":
        # Clean parted UGC bangs + solid side framing + cute chunky twin pigtails
        add_chunk((-0.105, 0.176, 0.140), (0.230, 0.090, 0.140), (0.12, 0.0, 0.14), 0.024)
        add_chunk((0.105, 0.176, 0.140), (0.230, 0.090, 0.140), (0.12, 0.0, -0.14), 0.024)
        add_chunk((-0.214, 0.062, 0.020), (0.078, 0.215, 0.182), (0.0, -0.05, 0.0), 0.020)
        add_chunk((0.214, 0.062, 0.020), (0.078, 0.215, 0.182), (0.0, 0.05, 0.0), 0.020)
        # Sculpted chunky twin-tails
        add_chunk((-0.295, -0.010, -0.025), (0.115, 0.310, 0.125), (0.05, 0.26, 0.0), 0.032)
        add_chunk((0.295, -0.010, -0.025), (0.115, 0.310, 0.125), (0.05, -0.26, 0.0), 0.032)
    else:  # messy UGC / Brown Charmer-style solid swept Roblox hair (zero gaps, cute & clean!)
        add_chunk((-0.115, 0.184, 0.142), (0.225, 0.090, 0.142), (0.12, 0.0, 0.14), 0.024)
        add_chunk((0.035, 0.190, 0.150), (0.230, 0.095, 0.148), (0.14, 0.0, -0.10), 0.024)
        add_chunk((0.145, 0.174, 0.128), (0.180, 0.086, 0.134), (0.10, 0.0, -0.20), 0.023)
        # Sculpted top swept cowlick volume
        add_chunk((-0.045, 0.252, 0.022), (0.250, 0.086, 0.290), (-0.12, 0.08, 0.10), 0.026)
        add_chunk((0.105, 0.244, -0.020), (0.215, 0.080, 0.270), (-0.14, -0.10, -0.12), 0.024)
        # Smooth temple sideburns hugging both cheeks
        add_chunk((-0.216, 0.084, 0.012), (0.080, 0.195, 0.200), (0.0, -0.04, 0.0), 0.022)
        add_chunk((0.216, 0.084, 0.012), (0.080, 0.195, 0.200), (0.0, 0.04, 0.0), 0.022)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(make_smooth_plastic_mat(f"{name}_mat", hair_color, roughness=0.42))
    return obj


def create_hat_obj(name, hat_type, parent):
    objs = []
    if hat_type in ("cap_red", "cap_navy"):
        col = [220, 38, 38] if hat_type == "cap_red" else [28, 54, 126]
        brim_col = col if hat_type == "cap_red" else [15, 23, 42]
        m_dome = make_smooth_plastic_mat(f"{name}_dome", col, 0.30)
        m_brim = make_smooth_plastic_mat(f"{name}_brim", brim_col, 0.24)

        # Dome (snug over canonical ra=0.214, h=0.204 SpecialMesh head)
        mesh = bpy.data.meshes.new(f"{name}_dome_m")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=14, radius=0.240)
        for v in list(bm.verts):
            if v.co.z < -0.012:
                v.co.z = -0.012
            else:
                v.co.z *= 0.62
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        dome = bpy.data.objects.new(f"{name}_dome", mesh)
        bpy.context.collection.objects.link(dome)
        dome.data.materials.append(m_dome)
        dome.parent = parent
        dome.location = (0.0, 0.005, 0.128)
        objs.append(dome)

        # Curved rounded baseball visor brim extending along -Y
        b_mesh = bpy.data.meshes.new(f"{name}_brim_m")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.220, radius2=0.220, depth=0.020)
        for v in bm.verts:
            if v.co.y > 0.02:
                v.co.y = 0.02
            else:
                v.co.y *= 1.48
                v.co.z -= (v.co.x * v.co.x) * 0.40
        bm.to_mesh(b_mesh)
        bm.free()
        for p in b_mesh.polygons:
            p.use_smooth = True
        brim = bpy.data.objects.new(f"{name}_brim", b_mesh)
        bpy.context.collection.objects.link(brim)
        brim.data.materials.append(m_brim)
        brim.parent = parent
        brim.location = (0.0, -0.06, 0.136)
        brim.rotation_euler = (-0.10, 0.0, 0.0)
        objs.append(brim)

        if hat_type == "cap_navy":
            badge = create_beveled_box_obj(f"{name}_badge", (0.052, 0.018, 0.056), 0.005, False, make_smooth_plastic_mat(f"{name}_gold", [250, 204, 21], 0.16))
            badge.parent = parent
            badge.location = (0.0, -0.238, 0.184)
            objs.append(badge)

    elif hat_type == "hardhat_yellow":
        mat = make_smooth_plastic_mat(f"{name}_mat", [246, 198, 36], 0.22)
        mat_band = make_smooth_plastic_mat(f"{name}_band", [42, 178, 240], 0.18)
        mesh = bpy.data.meshes.new(f"{name}_dome_m")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=14, radius=0.234)
        for v in list(bm.verts):
            if v.co.z < -0.012:
                v.co.z = -0.012
            else:
                v.co.z *= 0.64
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        dome = bpy.data.objects.new(f"{name}_dome", mesh)
        bpy.context.collection.objects.link(dome)
        dome.data.materials.append(mat)
        dome.parent = parent
        dome.location = (0.0, 0.0, 0.124)
        objs.append(dome)

        ridge = create_beveled_box_obj(f"{name}_ridge", (0.058, 0.37, 0.044), 0.008, False, mat_band)
        ridge.parent = parent
        ridge.location = (0.0, 0.0, 0.258)
        objs.append(ridge)

        # Signature sky-blue hard hat visor/goggle band cleanly above eyes (matches official Builderman!)
        mesh_b = bpy.data.meshes.new(f"{name}_brim_m")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=0.254, radius2=0.246, depth=0.032)
        bm.to_mesh(mesh_b)
        bm.free()
        brim = bpy.data.objects.new(f"{name}_brim", mesh_b)
        bpy.context.collection.objects.link(brim)
        brim.data.materials.append(mat_band)
        brim.parent = parent
        brim.location = (0.0, -0.022, 0.132)
        objs.append(brim)

    elif hat_type == "crown":
        mat = make_smooth_plastic_mat(f"{name}_gold", [250, 204, 21], 0.14)
        mesh = bpy.data.meshes.new(f"{name}_m")
        bm = bmesh.new()
        for k in range(5):
            a = (k * math.tau) / 5.0 + math.pi * 0.5
            bx, bz = math.cos(a) * 0.125, math.sin(a) * 0.125
            add_hair_blade(bm, (bx, 0.215, bz), (bx * 1.05, 0.305, bz * 1.05), 0.034, 0.005, 0.015, 0.005, (bx, 0, bz))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"{name}_spikes", mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(mat)
        obj.parent = parent
        objs.append(obj)

    elif hat_type == "toque_white":
        mat = make_smooth_plastic_mat(f"{name}_white", [252, 252, 252], 0.28)
        mesh = bpy.data.meshes.new(f"{name}_band")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.212, radius2=0.216, depth=0.11)
        bm.to_mesh(mesh)
        bm.free()
        band = bpy.data.objects.new(f"{name}_band", mesh)
        bpy.context.collection.objects.link(band)
        band.data.materials.append(mat)
        band.parent = parent
        band.location = (0.0, 0.0, 0.165)
        objs.append(band)

        puff = create_roblox_head_obj(f"{name}_puff", ra=0.240, h=0.105, rb=0.075, bulge=0.022, mat=mat)
        puff.parent = parent
        puff.location = (0.0, 0.0, 0.28)
        objs.append(puff)

    return objs


def create_speed_coil_obj(name, parent):
    """Authentic 5.5-turn 3D tubular helix Speed Coil with glowing Roblox Neon emission shader."""
    curve_data = bpy.data.curves.new(f"{name}_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.016
    curve_data.bevel_resolution = 5
    spline = curve_data.splines.new("POLY")
    n_pts = 110
    spline.points.add(n_pts - 1)
    turns = 5.5
    for i in range(n_pts):
        t = i / (n_pts - 1)
        ang = t * turns * math.tau
        r = 0.205
        z = mix(-0.44, -0.02, t)
        spline.points[i].co = (r * math.cos(ang), r * math.sin(ang), z, 1.0)
    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(make_smooth_plastic_mat(f"{name}_neon", [255, 42, 62], roughness=0.08, emission=2.8))
    obj.parent = parent
    return obj


def create_hand_prop_obj(name, prop_type, parent):
    if not prop_type:
        return []
    objs = []
    if prop_type == "mug":
        m_cup = make_smooth_plastic_mat(f"{name}_cup", [235, 58, 58], 0.18)
        mesh = bpy.data.meshes.new(f"{name}_m")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.095, radius2=0.098, depth=0.24)
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        cup = bpy.data.objects.new(f"{name}_cup", mesh)
        bpy.context.collection.objects.link(cup)
        cup.data.materials.append(m_cup)
        cup.parent = parent
        cup.location = (0.0, -0.21, -0.45)
        objs.append(cup)
    elif prop_type == "cola":
        m_can = make_smooth_plastic_mat(f"{name}_cola", [158, 56, 22], 0.18)
        mesh = bpy.data.meshes.new(f"{name}_m")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.088, radius2=0.088, depth=0.26)
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        can = bpy.data.objects.new(f"{name}_can", mesh)
        bpy.context.collection.objects.link(can)
        can.data.materials.append(m_can)
        can.parent = parent
        can.location = (0.0, -0.20, -0.45)
        objs.append(can)
    return objs


# ---------------- Full Articulated R6 / R15 Avatar Assembly ----------------
def build_avatar(name, cfg):
    theme = cfg.get("theme", "theo")
    pal = get_cast_preset(theme)
    if cfg.get("customPalette"):
        pal.update(cfg["customPalette"])
    if cfg.get("noAccessories"):
        pal["hat"] = None
        pal["details"] = [d for d in pal.get("details", []) if d != "speed_coil"]

    rig_mode = str(cfg.get("rig", "r6")).lower()
    is_r15 = rig_mode == "r15"
    drift_mode = cfg.get("driftMode", "none")

    root = bpy.data.objects.new(f"{name}_root", None)
    bpy.context.collection.objects.link(root)
    pos = cfg.get("pos", (0.0, 0.0, 0.0))
    root.location = to_bl(pos[0], pos[1], pos[2])
    # Yaw around +Y (SDF) == +Z (Blender); roll around +Z (SDF) == -Y (Blender); pitch around +X (SDF) == +X (Blender)
    root.rotation_euler = Euler((float(cfg.get("bodyPitch", 0.0)), -float(cfg.get("roll", 0.0)), float(cfg.get("yaw", 0.0))), "XYZ")

    waist = bpy.data.objects.new(f"{name}_waist", None)
    bpy.context.collection.objects.link(waist)
    waist.parent = root
    waist.location = (0.0, 0.0, -0.16)
    waist.rotation_euler = Euler((float(cfg.get("waistPitch", 0.0)), 0.0, 0.0), "XYZ")

    bevel_w = 0.001 if drift_mode == "minecraft-voxel" else 0.0215

    # 1. Torso (exact 2.0 x 2.0 x 1.0 studs = 0.68 x 0.34 x 0.68, 0.065-stud 45-deg chamfer!)
    torso_img = generate_torso_texture(theme, pal)
    torso_mat = make_textured_mat(f"{name}_torso_mat", torso_img, roughness=0.30)
    if is_r15:
        u_torso = create_beveled_box_obj(f"{name}_upper_torso", (0.68, 0.34, 0.484), bevel_w, True, torso_mat)
        u_torso.parent = waist
        u_torso.location = (0.0, 0.0, 0.435)
        l_torso = create_beveled_box_obj(f"{name}_lower_torso", (0.672, 0.336, 0.184), bevel_w, True, make_smooth_plastic_mat(f"{name}_lt_mat", pal["trim"], 0.34))
        l_torso.parent = waist
        l_torso.location = (0.0, 0.0, 0.095)
    else:
        torso = create_beveled_box_obj(f"{name}_torso", (0.68, 0.34, 0.68), bevel_w, True, torso_mat)
        torso.parent = waist
        torso.location = (0.0, 0.0, 0.34)

    # Low-profile rear hood rim only behind neck
    if "hood" in pal.get("details", []):
        hood_m = make_smooth_plastic_mat(f"{name}_hood_mat", pal["trim"], 0.36)
        hood = create_beveled_box_obj(f"{name}_hood", (0.42, 0.14, 0.075), 0.015, False, hood_m)
        hood.parent = waist
        hood.location = (0.0, 0.125, 0.675)

    # 2. Head seated via official Neck Motor6D (C0=(0,1,0), C1=(0,-0.5,0) -> torso_top + 0.50 studs = waist + 0.850;
    #    exact 1.25 x 1.25 stud SpecialMesh Head with rb = R/2 = 0.10625 sinking 0.125 studs flush into torso top!)
    head_pivot = bpy.data.objects.new(f"{name}_head_pivot", None)
    bpy.context.collection.objects.link(head_pivot)
    head_pivot.parent = waist
    head_pivot.location = (0.0, 0.0, 0.850)
    head_pivot.rotation_euler = Euler((float(cfg.get("headPitch", 0.0)), 0.0, float(cfg.get("headYaw", 0.0))), "XYZ")

    face_img = generate_face_decal_image(
        cfg.get("expression", "smile"),
        cfg.get("gazeX", 0.0),
        cfg.get("gazeY", 0.0),
        cfg.get("brows", ""),
    )
    head_mat = make_head_decal_mat(f"{name}_head_mat", pal["skin"], face_img)
    if drift_mode == "minecraft-voxel":
        head_obj = create_beveled_box_obj(f"{name}_head", (0.44, 0.44, 0.44), 0.001, False, head_mat)
    else:
        head_obj = create_roblox_head_obj(f"{name}_head", ra=0.2125, h=0.2125, rb=0.10625, bulge=0.0, mat=head_mat)
    head_obj.parent = head_pivot

    # Hair & Hats
    if drift_mode == "none":
        if pal.get("hairColor") and pal.get("hairStyle", "bald") != "bald":
            hair_obj = create_hair_obj(f"{name}_hair", pal["hairStyle"], pal["hairColor"])
            hair_obj.parent = head_pivot
        if pal.get("hat"):
            create_hat_obj(f"{name}_hat", pal["hat"], head_pivot)

    # 3. Left & Right Arms (exact flush 1.0 x 2.0 x 1.0 studs; YXZ Euler order prevents T-pose twist when pitched!)
    arm_img = generate_arm_texture(theme, pal)
    arm_mat = make_textured_mat(f"{name}_arm_mat", arm_img, roughness=0.30)
    for side, s_label in ((-1, "L"), (1, "R")):
        pitch = float(cfg.get("armLPitch" if side < 0 else "armRPitch", 0.0))
        a_roll = float(cfg.get("armLRoll" if side < 0 else "armRRoll", 0.0))
        elb = float(cfg.get("elbowLPitch" if side < 0 else "elbowRPitch", 0.0))

        sh = bpy.data.objects.new(f"{name}_sh_{s_label}", None)
        bpy.context.collection.objects.link(sh)
        sh.parent = waist
        sh.location = (side * 0.510, 0.0, 0.51)
        sh.rotation_mode = "YXZ"
        # Positive pitch swings arm forward (-Y in Blender -> -X rot); local Y roll abducts gently outward
        sh.rotation_euler = Euler((-pitch, -side * a_roll, 0.0), "YXZ")

        if is_r15:
            up_arm = create_beveled_box_obj(f"{name}_uparm_{s_label}", (0.336, 0.336, 0.334), bevel_w, False, arm_mat)
            up_arm.parent = sh
            up_arm.location = (0.0, 0.0, 0.0)
            elb_piv = bpy.data.objects.new(f"{name}_elb_{s_label}", None)
            bpy.context.collection.objects.link(elb_piv)
            elb_piv.parent = sh
            elb_piv.location = (0.0, 0.0, -0.17)
            elb_piv.rotation_euler = Euler((-elb, 0.0, 0.0), "XYZ")
            lo_arm = create_beveled_box_obj(f"{name}_loarm_{s_label}", (0.332, 0.332, 0.334), bevel_w, False, make_smooth_plastic_mat(f"{name}_hand_{s_label}", pal["skin"], 0.28))
            lo_arm.parent = elb_piv
            lo_arm.location = (0.0, 0.0, -0.17)
        else:
            arm_obj = create_beveled_box_obj(f"{name}_arm_{s_label}", (0.338, 0.338, 0.68), bevel_w, False, arm_mat)
            arm_obj.parent = sh
            arm_obj.location = (0.0, 0.0, -0.17)

        if "speed_coil" in pal.get("details", []) and side == 1 and drift_mode == "none":
            create_speed_coil_obj(f"{name}_coil", sh)

        active_prop = cfg.get("handPropL") if side < 0 else (cfg.get("handPropR") or ("mug" if cfg.get("hasMug") else None))
        if active_prop and drift_mode == "none":
            create_hand_prop_obj(f"{name}_prop_{s_label}", active_prop, sh)

    # 4. Left & Right Legs (exact flush 1.0 x 2.0 x 1.0 studs with Classic Pants + flush Sneakers)
    leg_img = generate_leg_texture(theme, pal)
    leg_mat = make_textured_mat(f"{name}_leg_mat", leg_img, roughness=0.34)
    for side, s_label in ((-1, "L"), (1, "R")):
        pitch = float(cfg.get("legLPitch" if side < 0 else "legRPitch", 0.0))
        knee = float(cfg.get("kneeLPitch" if side < 0 else "kneeRPitch", 0.0))

        hip = bpy.data.objects.new(f"{name}_hip_{s_label}", None)
        bpy.context.collection.objects.link(hip)
        hip.parent = root
        hip.location = (side * 0.170, 0.0, -0.16)
        hip.rotation_euler = Euler((-pitch, 0.0, 0.0), "XYZ")

        if is_r15:
            up_leg = create_beveled_box_obj(f"{name}_upleg_{s_label}", (0.336, 0.336, 0.334), bevel_w, True, leg_mat)
            up_leg.parent = hip
            up_leg.location = (0.0, 0.0, -0.168)
            kn_piv = bpy.data.objects.new(f"{name}_knee_{s_label}", None)
            bpy.context.collection.objects.link(kn_piv)
            kn_piv.parent = hip
            kn_piv.location = (0.0, 0.0, -0.34)
            kn_piv.rotation_euler = Euler((-knee, 0.0, 0.0), "XYZ")
            lo_leg = create_beveled_box_obj(f"{name}_loleg_{s_label}", (0.334, 0.334, 0.334), bevel_w, True, leg_mat)
            lo_leg.parent = kn_piv
            lo_leg.location = (0.0, 0.0, -0.172)
        else:
            leg_obj = create_beveled_box_obj(f"{name}_leg_{s_label}", (0.338, 0.338, 0.68), bevel_w, True, leg_mat)
            leg_obj.parent = hip
            leg_obj.location = (0.0, 0.0, -0.34)

    return root


# ---------------- Scene Setup, Studio Lighting & Backdrops ----------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _IMG_CACHE.clear()


def setup_render_engine(samples=16):
    scene = bpy.context.scene
    avail = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in avail else ("BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in avail else avail[0])
    scene.render.engine = engine
    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = samples
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    return scene


def setup_studio_world_and_lights(bg_top=(219, 234, 254), bg_bot=(241, 245, 249)):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("RobloxWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.62

    tex_co = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -0.15
    mr.inputs["From Max"].default_value = 0.45
    mr.clamp = True
    mix_c = nt.nodes.new("ShaderNodeMix")
    mix_c.data_type = "RGBA"
    mix_c.inputs[6].default_value = rgb_lin(bg_bot)
    mix_c.inputs[7].default_value = rgb_lin(bg_top)

    nt.links.new(tex_co.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], mix_c.inputs[0])
    nt.links.new(mix_c.outputs[2], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Rich, non-clipped Roblox Studio lighting: vivid BrickColors + crisp 3-plane shading + soft grounded floor shadow
    sun_d = bpy.data.lights.new("KeySun", type="SUN")
    sun_d.energy = 1.45
    sun_d.angle = math.radians(7.0)
    sun_d.color = (1.0, 0.99, 0.96)
    sun = bpy.data.objects.new("KeySun", sun_d)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = Euler((math.radians(44), math.radians(-10), math.radians(-38)), "XYZ")

    # Gentle cool fill so shaded sides stay rich without washing out bright yellows
    fill_d = bpy.data.lights.new("FillArea", type="AREA")
    fill_d.energy = 18.0
    fill_d.size = 3.5
    fill_d.color = (0.86, 0.93, 1.0)
    fill = bpy.data.objects.new("FillArea", fill_d)
    bpy.context.collection.objects.link(fill)
    fill.location = to_bl(-2.4, 1.3, 3.0)
    fill.rotation_euler = (Vector((0, 0, 0)) - fill.location).to_track_quat("-Z", "Y").to_euler()
    fill.visible_shadow = False


def build_studio_floor(floor_y=-0.86, col1=(182, 194, 210), col2=(168, 182, 198)):
    size = 512
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[:, :, 3] = 255
    g = np.linspace(0, 8, size, endpoint=False)
    GX, GY = np.meshgrid(g, g)
    fx = GX - np.floor(GX)
    fy = GY - np.floor(GY)
    seam = (fx < 0.035) | (fx > 0.965) | (fy < 0.035) | (fy > 0.965)
    chk = ((np.floor(GX).astype(int) + np.floor(GY).astype(int)) & 1) == 1
    c1 = np.array(col1, dtype=np.uint8)
    c2 = np.array(col2, dtype=np.uint8)
    cs = (np.array(col2, dtype=np.float32) * 0.85).astype(np.uint8)
    arr[:, :, :3] = np.where(chk[:, :, None], c1, c2)
    arr[seam, :3] = cs
    img = numpy_to_blender_image("studio_floor_tex", arr)

    mesh = bpy.data.meshes.new("StudioFloor")
    bm = bmesh.new()
    s = 9.0
    v1 = bm.verts.new((-s, -s, floor_y))
    v2 = bm.verts.new((s, -s, floor_y))
    v3 = bm.verts.new((s, s, floor_y))
    v4 = bm.verts.new((-s, s, floor_y))
    f = bm.faces.new((v1, v2, v3, v4))
    uv = bm.loops.layers.uv.new("UVMap")
    rep = 4.5
    for loop, co_uv in zip(f.loops, [(0, 0), (rep, 0), (rep, rep), (0, rep)]):
        loop[uv].uv = co_uv
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("StudioFloor", mesh)
    bpy.context.collection.objects.link(obj)
    mat = make_textured_mat("StudioFloorMat", img, roughness=0.45)
    # Set Repeat on floor texture
    for n in mat.node_tree.nodes:
        if n.type == "TEX_IMAGE":
            n.extension = "REPEAT"
    obj.data.materials.append(mat)
    return obj


def build_subway_backdrop():
    # Crisp, vibrant story.mp4-style subway carriage: bright ivory wall, colorful overhead ad banners,
    # dark-navy night windows with glowing city streaks, and royal-blue molded commuter seats!
    m_wall = make_smooth_plastic_mat("SubWall", [236, 240, 246], 0.36)
    m_trim = make_smooth_plastic_mat("SubTrim", [82, 96, 118], 0.30)
    m_win = make_smooth_plastic_mat("SubWin", [26, 36, 56], 0.12)
    m_streak = make_smooth_plastic_mat("SubStreak", [250, 224, 130], 0.10, emission=1.1)
    m_seat = make_smooth_plastic_mat("SubSeat", [37, 118, 224], 0.24)
    m_seat_hi = make_smooth_plastic_mat("SubSeatHi", [56, 148, 244], 0.22)
    m_ad_blue = make_smooth_plastic_mat("SubAdB", [56, 189, 248], 0.26)
    m_ad_yel = make_smooth_plastic_mat("SubAdY", [250, 204, 21], 0.26)
    m_ad_grn = make_smooth_plastic_mat("SubAdG", [74, 222, 128], 0.26)
    m_bar = make_smooth_plastic_mat("SubBar", [214, 222, 232], 0.16)
    m_strap = make_smooth_plastic_mat("SubStrap", [245, 158, 11], 0.24)

    # Bright rear carriage wall
    wall = create_beveled_box_obj("SubWall", (5.8, 0.12, 3.2), 0.01, False, m_wall)
    wall.location = to_bl(0.0, 0.50, -1.14)
    ad_mats = [m_ad_blue, m_ad_yel, m_ad_grn]
    for idx_w, wx in enumerate((-1.25, 0.0, 1.25)):
        # Overhead colorful subway ad frame above each window
        ad = create_beveled_box_obj(f"SubAd_{idx_w}", (0.92, 0.04, 0.20), 0.008, False, ad_mats[idx_w])
        ad.location = to_bl(wx, 1.15, -1.06)
        # Dark night window frame + glass + glowing city light streaks
        frame = create_beveled_box_obj(f"SubWinF_{idx_w}", (1.06, 0.06, 0.72), 0.014, False, m_trim)
        frame.location = to_bl(wx, 0.64, -1.05)
        glass = create_beveled_box_obj(f"SubWinG_{idx_w}", (0.94, 0.04, 0.60), 0.006, False, m_win)
        glass.location = to_bl(wx, 0.64, -1.03)
        for sy_off, sx_off, sw in ((0.12, -0.15, 0.34), (-0.08, 0.18, 0.40)):
            st = create_beveled_box_obj(f"SubSt_{idx_w}_{sy_off}", (sw, 0.02, 0.035), 0.004, False, m_streak)
            st.location = to_bl(wx + sx_off, 0.64 + sy_off, -1.00)

    # Crisp royal-blue commuter bench seats on right & left
    for sx, tag in ((0.62, "R"), (-0.92, "L")):
        cush = create_beveled_box_obj(f"SubSeat_{tag}", (0.78, 0.56, 0.13), 0.020, False, m_seat_hi)
        cush.location = to_bl(sx, -0.42, -0.78)
        back = create_beveled_box_obj(f"SubBack_{tag}", (0.78, 0.13, 0.58), 0.020, False, m_seat)
        back.location = to_bl(sx, -0.09, -1.00)
        base = create_beveled_box_obj(f"SubBase_{tag}", (0.72, 0.48, 0.36), 0.01, False, m_trim)
        base.location = to_bl(sx, -0.66, -0.78)

    # Overhead rail & amber straps (shadow-free so ceiling rails don't dump dark blotches onto character faces)
    rail = create_beveled_box_obj("SubRail", (5.0, 0.04, 0.04), 0.008, False, m_bar)
    rail.location = to_bl(0.0, 1.40, 0.04)
    rail.visible_shadow = False
    for hx in (-0.72, 0.0, 0.72):
        cord = create_beveled_box_obj(f"StrapC_{hx}", (0.024, 0.024, 0.24), 0.005, False, m_trim)
        cord.location = to_bl(hx, 1.26, 0.04)
        cord.visible_shadow = False
        ring = create_beveled_box_obj(f"StrapH_{hx}", (0.16, 0.036, 0.11), 0.012, False, m_strap)
        ring.location = to_bl(hx, 1.09, 0.04)
        ring.visible_shadow = False


def setup_camera(ro, ta, fov_factor=1.95, width=360, height=640):
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("Cam")
    # Convert SDF fov factor (rd = rt*nx + up*ny + fw*fov) to Blender focal length (sensor_height=24mm)
    cam_data.sensor_fit = "VERTICAL"
    cam_data.sensor_height = 24.0
    cam_data.lens = 12.0 * float(fov_factor)
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = to_bl(ro)
    direction = to_bl(ta) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.resolution_x = int(width)
    scene.render.resolution_y = int(height)
    scene.render.resolution_percentage = 100
    return cam


def render_still(out_path):
    abs_out = os.path.abspath(out_path)
    os.makedirs(os.path.dirname(abs_out), exist_ok=True)
    # Write to a staging temp file & atomically replace so Windows Defender/locks never cause OpenImageIO write errors
    tmp_out = abs_out + ".tmp.png"
    bpy.context.scene.render.filepath = tmp_out
    bpy.ops.render.render(write_still=True)
    import time
    for attempt in range(5):
        try:
            os.replace(tmp_out, abs_out)
            return
        except OSError:
            time.sleep(0.15 * (attempt + 1))
    os.replace(tmp_out, abs_out)


# ---------------- Mode 1: Showcase & Library Panels ----------------
def render_showcase(raw_dir, res_scale=1.0, samples=16):
    os.makedirs(raw_dir, exist_ok=True)

    def run_single(fname, w, h, avatar_cfg, ro, ta, fov=1.95, floor=True):
        clear_scene()
        setup_render_engine(samples)
        setup_studio_world_and_lights((244, 248, 252), (252, 253, 255))
        if floor:
            build_studio_floor(-0.86, (236, 240, 246), (226, 232, 240))
        build_avatar("hero", avatar_cfg)
        setup_camera(ro, ta, fov, int(w * res_scale), int(h * res_scale))
        render_still(os.path.join(raw_dir, fname))

    # 3-View Turnaround (clean natural R6 arms, mug held slightly forward at +0.26!)
    for fname, yaw in [("turn_front.png", 0.0), ("turn_3q.png", 0.68), ("turn_side.png", 1.52)]:
        run_single(fname, 420, 520, dict(yaw=yaw, armLPitch=0.0, armRPitch=0.26, hasMug=True, theme="theo", expression="smile"), (0, 0.22, 2.85), (0, 0.04, 0), 1.95)

    # 6 Classic Avatars (authentic R6 thumbnail stance — crisp hanging/forward arms!)
    classic = [
        ("avatar_noob.png", "noob", "r6", "smile", False, 0.0, 0.06),
        ("avatar_guest.png", "guest", "r6", "grin", False, 0.04, 0.14),
        ("avatar_bacon.png", "bacon", "r6", "smile", False, 0.0, 0.08),
        ("avatar_builderman.png", "builderman", "r6", "smirk", False, 0.04, 0.14),
        ("avatar_obby.png", "obby", "r6", "grin", False, -0.06, 0.24),
        ("avatar_theo.png", "theo", "r6", "smile", True, 0.0, 0.26),
    ]
    for fname, thm, rig, expr, mug, al, ar in classic:
        run_single(
            fname, 260, 340,
            dict(yaw=0.30, rig=rig, armLPitch=al, armRPitch=ar, theme=thm, expression=expr, hasMug=mug),
            (0, 0.24, 2.82), (0, 0.04, 0), 1.95
        )

    # 10 Classic Faces Atlas (clean tight head framing!)
    for fname, expr in [
        ("face_smile.png", "smile"), ("face_chill.png", "chill"),
        ("face_man.png", "man_face"), ("face_smirk.png", "smirk"),
        ("face_grin.png", "grin"), ("face_deadpan.png", "deadpan"),
        ("face_shocked.png", "shocked"), ("face_tears.png", "tears"),
        ("face_angry.png", "angry"), ("face_dizzy.png", "dizzy"),
    ]:
        run_single(fname, 220, 220, dict(yaw=0.10, theme="noob", expression=expr), (0, 0.72, 1.32), (0, 0.71, 0), 1.95, floor=False)

    # R15 Showcase Avatar (Y2K articulated knees/elbows)
    run_single(
        "avatar_y2k_r15.png", 360, 460,
        dict(yaw=0.30, rig="r15", armLPitch=0.08, armRPitch=0.38, armLRoll=0.05, armRRoll=0.05, elbowRPitch=0.45, kneeLPitch=0.12, theme="y2k", expression="smirk"),
        (0, 0.22, 2.82), (0, 0.04, 0), 1.95
    )


# ---------------- Mode 2: Declarative Episode Spec (--spec) ----------------
def resolve_actor_motion(actor, phase=0.5):
    p0 = actor.get("fromPos") or actor.get("pos") or [0.0, 0.0, 0.0]
    p1 = actor.get("toPos") or actor.get("pos") or p0
    t = smoothstep(0.0, 1.0, phase)
    pos = [mix(p0[i], p1[i], t) for i in range(3)]
    yaw = mix(float(actor.get("fromYaw", actor.get("yaw", 0.0))), float(actor.get("toYaw", actor.get("yaw", 0.0))), phase)
    roll = mix(float(actor.get("fromRoll", actor.get("roll", 0.0))), float(actor.get("toRoll", actor.get("roll", 0.0))), t)
    waist_pitch = float(actor.get("waistPitch", 0.0))
    head_yaw = float(actor.get("headYaw", 0.0))
    head_pitch = float(actor.get("headPitch", 0.0))
    arm_l, arm_r = -0.08, -0.10
    roll_l, roll_r = 0.0, 0.0
    elb_l, elb_r = 0.0, 0.0
    leg_l, leg_r = 0.0, 0.0
    kn_l, kn_r = 0.0, 0.0
    body_pitch = float(actor.get("bodyPitch", 0.0))

    pose = actor.get("pose", "idle")
    cyc = math.sin(phase * math.pi * 4.0)
    if pose in ("walk", "run", "sprint"):
        amp = 0.45 if pose == "walk" else 0.75
        arm_l, arm_r = cyc * amp, -cyc * amp
        roll_l, roll_r = 0.04, 0.04
        elb_l, elb_r = 0.35, 0.35
        leg_l, leg_r = -cyc * amp, cyc * amp
        kn_l, kn_r = max(0.0, cyc * amp * 0.75), max(0.0, -cyc * amp * 0.75)
    elif pose in ("jump", "hop"):
        pos[1] += math.sin(phase * math.pi) * 0.42
        arm_l, arm_r = -0.85, 0.65
        roll_l, roll_r = 0.16, 0.16
        leg_l, leg_r = 0.45, -0.45
    elif pose == "cheer":
        arm_l, arm_r = 2.65, 2.65
        roll_l, roll_r = 0.20, 0.20
    elif pose == "recoil":
        rt = smoothstep(0.05, 0.6, phase)
        waist_pitch = -0.22 * rt
        arm_l, arm_r = 0.58 * rt, 0.55 * rt
        roll_l, roll_r = 0.04 * rt, 0.04 * rt
    elif pose == "sit":
        pos[1] -= 0.18
        leg_l, leg_r = 1.48, 1.48
        kn_l, kn_r = -1.25, -1.25
        arm_l, arm_r = 0.25, 0.25
    elif pose == "hang_strap":
        pos[1] += 0.30
        roll += math.sin(phase * math.pi * 2.0) * 0.14
        arm_r, arm_l = 3.12, -0.08

    return dict(
        pos=pos, yaw=yaw, roll=roll, bodyPitch=body_pitch, waistPitch=waist_pitch,
        headYaw=head_yaw, headPitch=head_pitch,
        armLPitch=arm_l, armRPitch=arm_r, armLRoll=roll_l, armRRoll=roll_r,
        elbowLPitch=elb_l, elbowRPitch=elb_r,
        legLPitch=leg_l, legRPitch=leg_r, kneeLPitch=kn_l, kneeRPitch=kn_r,
    )


def resolve_cam_for_shot(shot, phase=0.5):
    cam = shot.get("camera") or {}
    preset = cam.get("preset", "medium")
    ro, ta, fov = [0.0, 0.38, 3.42], [0.0, 0.12, 0.0], float(cam.get("fov", 1.9))
    if preset == "close_up":
        ro, ta = [0.0, 0.46, 2.45], [0.0, 0.28, 0.08]
    elif preset == "push_in":
        ro = [-0.08, mix(0.42, 0.40, phase), mix(3.92, 3.42, phase)]
        ta = [-0.06, 0.16, 0.05]
    elif preset == "pull_out":
        ro = [0.0, mix(0.38, 0.44, phase), mix(2.85, 3.62, phase)]
        ta = [0.0, 0.14, 0.0]
    elif preset in ("wide_two_shot", "wide_aisle"):
        ro, ta = [0.0, 0.44, 3.82], [0.0, 0.12, 0.0]
    if "ro" in cam:
        ro = cam["ro"]
    if "ta" in cam:
        ta = cam["ta"]
    return ro, ta, fov


def render_episode_spec(spec_path, raw_dir, out_dir, shots_only=False, samples=16):
    with open(spec_path, "r", encoding="utf-8-sig") as f:
        spec = json.load(f)

    os.makedirs(raw_dir, exist_ok=True)
    avatars_dir = os.path.join(out_dir, "avatars") if out_dir else os.path.join(raw_dir, "avatars")
    os.makedirs(avatars_dir, exist_ok=True)

    slug = "".join(ch if ch.isalnum() or ch in "_-" else "_" for ch in (spec.get("slug") or "episode"))
    cast_list = spec.get("cast") or [{"id": "hero", "name": "Hero", "archetype": "chibi-plush", "theme3d": "theo"}]
    cast_map = {}
    cast_entries = []
    for idx, c in enumerate(cast_list):
        cid = c.get("id", f"cast_{idx}")
        vis = c.get("visualDNA") or {}
        entry = dict(
            id=cid,
            name=c.get("name", cid),
            rig=vis.get("rig") or c.get("rig") or spec.get("rig", "r6"),
            theme=map_archetype_to_theme(vis.get("archetype") or c.get("archetype", ""), vis.get("theme3d") or c.get("theme3d", "")),
            noAccessories=bool(vis.get("noAccessories", c.get("noAccessories", False))),
            defaultFace=vis.get("face") or c.get("face", "smile"),
            performanceDNA=c.get("performanceDNA") or {},
        )
        cast_map[cid] = entry
        cast_entries.append(entry)
    primary = cast_entries[0]

    # 1. Turnaround Sheet Views
    for fname, yaw in [("turn_front.png", 0.0), ("turn_3q.png", 0.68), ("turn_side.png", 1.52)]:
        clear_scene()
        setup_render_engine(samples)
        setup_studio_world_and_lights()
        build_studio_floor()
        build_avatar("hero", dict(yaw=yaw, rig=primary["rig"], theme=primary["theme"], noAccessories=primary["noAccessories"], expression=primary["defaultFace"]))
        setup_camera((0, 0.22, 2.75), (0, 0.04, 0), 1.95, 420, 520)
        render_still(os.path.join(raw_dir, fname))

    # 2. Cast Acting Sheet & 256x256 Avatars
    for idx, ce in enumerate(cast_entries):
        gaze_x = 0.75 if idx % 2 == 0 else -0.60
        brows = "flat" if ce["defaultFace"] == "deadpan" else ("left-up-right-down" if idx % 2 == 0 else "right-up-left-down")
        pose_cfg = dict(
            yaw=0.24 if idx % 2 == 0 else -0.22,
            headYaw=clamp(gaze_x * 0.22, -0.24, 0.24),
            armLPitch=-0.12, armRPitch=1.12,
            rig=ce["rig"], theme=ce["theme"], noAccessories=ce["noAccessories"],
            expression=ce["defaultFace"], gazeX=gaze_x, gazeY=-0.10, brows=brows,
        )
        clear_scene()
        setup_render_engine(samples)
        setup_studio_world_and_lights()
        build_studio_floor()
        build_avatar(f"cast_{idx}", pose_cfg)
        setup_camera((0, 0.22, 2.75), (0, 0.04, 0), 1.95, 380, 460)
        render_still(os.path.join(raw_dir, f"cast_acting_{idx}.png"))

        setup_camera((0.08, 0.70, 1.42), (0, 0.65, 0), 2.08, 256, 256)
        render_still(os.path.join(avatars_dir, f"{ce['id']}_avatar.png"))

    # 3. Shots (Keyframes + optional animation frames)
    backdrop = spec.get("backdrop", "studio")
    shots = spec.get("shots") or []
    stage_targets = {"empty_seat": [0.62, -0.32, -0.78], "center_strap": [0.0, 1.06, 0.04]}
    for st in spec.get("stageTargets") or []:
        if st.get("id") and st.get("pos"):
            stage_targets[st["id"]] = st["pos"]

    def render_shot_frame(s_idx, phase, w, h, out_file):
        shot = shots[s_idx]
        clear_scene()
        setup_render_engine(samples)
        if backdrop == "subway_car":
            setup_studio_world_and_lights((226, 232, 240), (241, 245, 249))
            build_studio_floor(-0.86, (148, 156, 170), (138, 146, 160))
            build_subway_backdrop()
        else:
            setup_studio_world_and_lights()
            build_studio_floor()

        actors = shot.get("actors") or [{"castId": primary["id"], "pos": [0, 0, 0.05], "yaw": 0.12}]
        mots = [resolve_actor_motion(ac, phase) for ac in actors]
        tmap = dict(stage_targets)
        for ac, mot in zip(actors, mots):
            if ac.get("castId"):
                tmap[ac["castId"]] = [mot["pos"][0], mot["pos"][1] + 0.65, mot["pos"][2]]

        for idx_a, (ac, mot) in enumerate(zip(actors, mots)):
            cdef = cast_map.get(ac.get("castId"), primary)
            perf = shot.get("performance") if idx_a == 0 else None
            gaze_obj = ac.get("gaze")
            tgt_id = (gaze_obj.get("targetId") if isinstance(gaze_obj, dict) else (gaze_obj if isinstance(gaze_obj, str) else "")) or (perf.get("gazeTarget", "") if perf else "")
            gx, gy = 0.0, 0.0
            if tgt_id and tgt_id != ac.get("castId") and tgt_id in tmap:
                tp = tmap[tgt_id]
                dx = tp[0] - mot["pos"][0]
                dy = tp[1] - (mot["pos"][1] + 0.72)
                dz = tp[2] - mot["pos"][2]
                cy, sy = math.cos(-mot["yaw"]), math.sin(-mot["yaw"])
                rx = cy * dx + sy * dz
                rz = -sy * dx + cy * dz
                gx = clamp(rx / math.hypot(rx, max(0.65, abs(rz))), -0.95, 0.95)
                gy = clamp(dy / 1.15, -0.85, 0.85)
                mot["headYaw"] += clamp(gx * 0.24, -0.28, 0.28)
            inter = ac.get("interaction") or (shot.get("interaction") if idx_a == 0 else None)
            if inter and ac.get("pose") not in ("hang_strap", "faceplant"):
                intent = str(inter.get("intent", "hold")).lower()
                hand = str(inter.get("hand", "right")).lower()
                tpitch = 1.42 if intent == "point" else (1.18 if intent == "present" else 1.06)
                if hand in ("left", "both"):
                    mot["armLPitch"] = tpitch
                if hand in ("right", "both"):
                    mot["armRPitch"] = tpitch

            mot.update(
                rig=ac.get("rig") or cdef["rig"],
                theme=cdef["theme"],
                noAccessories=cdef["noAccessories"],
                expression=ac.get("expression") or cdef["defaultFace"],
                brows=ac.get("brows") or (perf.get("eyebrows", "") if perf else ""),
                gazeX=gx,
                gazeY=gy,
            )
            build_avatar(f"actor_{idx_a}", mot)

        ro, ta, fov = resolve_cam_for_shot(shot, phase)
        setup_camera(ro, ta, fov, w, h)
        render_still(out_file)

    for s_idx in range(len(shots)):
        render_shot_frame(s_idx, 0.55, 360, 640, os.path.join(raw_dir, f"{slug}_shot_{s_idx}.png"))

    if not shots_only:
        total_sec = float(spec.get("durationSeconds", len(shots) * 3.75))
        fps = 2.4 if total_sec > 20 else 3.2
        f_idx = 0
        for s_idx, sh in enumerate(shots):
            dur = float(sh.get("durationSec", total_sec / max(1, len(shots))))
            n_frames = max(4, round(dur * fps))
            for k in range(n_frames):
                ph = (k + 0.5) / n_frames
                render_shot_frame(s_idx, ph, 270, 480, os.path.join(raw_dir, f"{slug}_anim_{f_idx:04d}.png"))
                f_idx += 1


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(description="Blender 3D Roblox R6/R15 Mesh Renderer")
    ap.add_argument("--mode", choices=["showcase", "spec"], default="showcase")
    ap.add_argument("--spec", default="")
    ap.add_argument("--raw-dir", required=True)
    ap.add_argument("--out-dir", default="")
    ap.add_argument("--shots-only", action="store_true")
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--res-scale", type=float, default=1.0)
    args = ap.parse_args(argv)

    if args.spec or args.mode == "spec":
        render_episode_spec(args.spec, args.raw_dir, args.out_dir, shots_only=args.shots_only, samples=args.samples)
    else:
        render_showcase(args.raw_dir, res_scale=args.res_scale, samples=args.samples)
    print("BLENDER_RENDER_DONE")


if __name__ == "__main__":
    main()
