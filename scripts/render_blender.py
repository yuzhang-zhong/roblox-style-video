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

    def seg(ax, ay, bx, by, r, rgb=(10.0, 12.0, 16.0), alpha=1.0):
        paint(sd_seg_2d_np(U, V, ax, ay, bx, by) - r, rgb, alpha)

    def ellipse_sd(px, py, rx, ry):
        return (np.hypot(px / rx, py / ry) - 1.0) * min(rx, ry)

    ink = (10.0, 12.0, 16.0)
    white = (255.0, 255.0, 255.0)
    silver = (196.0, 204.0, 214.0)
    tear_main = (46.0, 186.0, 255.0)
    tear_glow = (170.0, 236.0, 255.0)

    gx = clamp(float(gaze_x), -1.0, 1.0)
    gy = clamp(float(gaze_y), -1.0, 1.0)
    bm = str(brows or "").lower()

    def draw_custom_brows(eye_x=0.165, base_y=0.37):
        if not bm or bm == "none":
            return False
        if bm in ("left-up-right-down", "asymmetrical"):
            seg(-eye_x - 0.09, base_y + 0.02, -eye_x + 0.08, base_y + 0.07, 0.018)
            seg(eye_x - 0.08, base_y - 0.03, eye_x + 0.10, base_y + 0.01, 0.018)
        elif bm == "right-up-left-down":
            seg(-eye_x - 0.10, base_y + 0.01, -eye_x + 0.08, base_y - 0.03, 0.018)
            seg(eye_x - 0.08, base_y + 0.07, eye_x + 0.09, base_y + 0.02, 0.018)
        elif bm == "furrowed":
            seg(-eye_x - 0.10, base_y + 0.04, -eye_x + 0.09, base_y - 0.05, 0.022)
            seg(eye_x - 0.09, base_y - 0.05, eye_x + 0.10, base_y + 0.04, 0.022)
        elif bm == "worried":
            seg(-eye_x - 0.10, base_y - 0.03, -eye_x + 0.08, base_y + 0.06, 0.018)
            seg(eye_x - 0.08, base_y + 0.06, eye_x + 0.10, base_y - 0.03, 0.018)
        elif bm == "raised":
            for s in (-1.0, 1.0):
                bx = U - s * eye_x
                arch = base_y + 0.05 - bx * bx * 3.5
                paint(np.maximum(np.abs(V - arch) - 0.017, np.abs(bx) - 0.09), ink, 1.0)
        elif bm == "flat":
            seg(-eye_x - 0.09, base_y, -eye_x + 0.09, base_y, 0.018)
            seg(eye_x - 0.09, base_y, eye_x + 0.09, base_y, 0.018)
        return True

    if expression == "man_face":
        for s in (-1.0, 1.0):
            seg(s * 0.09, 0.255, s * 0.34, 0.295, 0.026)
            seg(s * 0.34, 0.295, s * 0.49, 0.240, 0.020)
            seg(s * 0.12, 0.205, s * 0.36, 0.220, 0.008)
            seg(s * 0.36, 0.220, s * 0.48, 0.180, 0.007)
            ex = (U - s * 0.275) * s
            ey = V - 0.105
            top_y = 0.052 - ex * ex * 1.4 - np.where(ex > 0.0, ex * 0.08, 0.0)
            bot_y = -0.046 + ex * ex * 0.8
            d_eye = np.maximum(np.maximum(ey - top_y, bot_y - ey), np.abs(ex) - 0.145)
            paint(d_eye - 0.014, ink, 1.0)
            paint(d_eye, white, 1.0)
            paint(np.maximum(np.abs(ey - top_y) - 0.016, np.abs(ex) - 0.155), ink, 1.0)
            px = (U - s * 0.275) - gx * 0.045
            py = ey - gy * 0.016 - 0.002
            paint(np.maximum(d_eye, ellipse_sd(px, py, 0.048, 0.048)), ink, 1.0)
            paint(np.maximum(d_eye, ellipse_sd(px + 0.016, py - 0.015, 0.013, 0.013)), white, 0.90)
        u_m = np.clip(U, -0.26, 0.29)
        m_y = -0.345 + np.maximum(0.0, u_m + 0.10) ** 2 * 0.62
        paint(np.hypot(U - u_m, V - m_y) - 0.015, ink, 1.0)
        seg(-0.265, -0.375, -0.260, -0.320, 0.012)
        dim_t = np.clip((V + 0.42) / 0.34, 0.0, 1.0)
        dim_x = 0.33 + dim_t * 0.115 + dim_t * dim_t * 0.02
        dim_y = -0.42 + dim_t * 0.34
        paint(np.hypot(U - dim_x, V - dim_y) - 0.011, ink, 0.92)

    elif expression == "chill":
        for s in (-1.0, 1.0):
            ex = U - (s * 0.165 + gx * 0.038)
            ey = V - (0.245 + gy * 0.022)
            d_half = np.maximum(ellipse_sd(ex, ey, 0.070, 0.082), ey - 0.010)
            d_lid = sd_seg_2d_np(ex, ey, -0.082, 0.010, 0.082, 0.010) - 0.016
            paint(np.minimum(d_half, d_lid), ink, 1.0)
        draw_custom_brows(0.165, 0.38)
        u_c = np.clip(U, -0.36, 0.36)
        t_c = u_c / 0.36
        top_arc = -0.285 + t_c * t_c * 0.165
        bot_arc = -0.395 + t_c * t_c * 0.275
        paint(np.maximum(np.maximum(V - top_arc, bot_arc - V), np.abs(U) - 0.365), ink, 1.0)

    elif expression == "smirk":
        for s in (-1.0, 1.0):
            ex = U - (s * 0.175 + gx * 0.040)
            ey = V - (0.225 + gy * 0.022)
            ang = s * 0.42
            rx = math.cos(ang) * ex - math.sin(ang) * ey
            ry = math.sin(ang) * ex + math.cos(ang) * ey
            paint(ellipse_sd(rx, ry, 0.056, 0.088), ink, 1.0)
        if not draw_custom_brows(0.175, 0.40):
            bl = U + 0.19
            paint(np.maximum(np.abs(V - (0.375 - bl * bl * 6.0)) - 0.020, np.abs(bl) - 0.092), ink, 1.0)
            br = U - 0.19
            paint(np.maximum(np.abs(V - (0.425 + br * 0.18 - br * br * 3.6)) - 0.022, np.abs(br) - 0.120), ink, 1.0)
        u_c = np.clip(U, -0.34, 0.40)
        t_c = (u_c - 0.03) / 0.37
        lift = u_c * 0.24
        top_arc = -0.265 + lift + t_c * t_c * 0.165
        bot_arc = -0.365 + lift + t_c * t_c * 0.265
        u_bound = np.where(U < -0.345, -0.345 - U, U - 0.405)
        paint(np.maximum(np.maximum(V - top_arc, bot_arc - V), u_bound), ink, 1.0)

    elif expression == "grin":
        for s in (-1.0, 1.0):
            ex = U - (s * 0.255 + gx * 0.044)
            ey = V - (0.205 + gy * 0.025)
            paint(ellipse_sd(ex, ey, 0.096, 0.160), ink, 1.0)
            paint(ellipse_sd(ex, ey, 0.086, 0.148), white, 1.0)
            paint(ellipse_sd(ex, ey - 0.005, 0.072, 0.128), ink, 1.0)
            paint(ellipse_sd(ex + 0.024, ey - 0.052, 0.018, 0.032), white, 0.94)
            if not bm or bm == "none":
                bx = U - s * 0.255
                paint(np.maximum(np.abs(V - (0.405 - bx * bx * 4.8)) - 0.018, np.abs(bx) - 0.098), ink, 1.0)
        draw_custom_brows(0.255, 0.43)
        u_g = np.clip(U, -0.39, 0.39)
        t_g = u_g / 0.39
        top_arc = -0.245 + t_g * t_g * 0.185
        bot_arc = -0.405 + t_g * t_g * 0.345
        d_grin = np.maximum(np.maximum(V - top_arc, bot_arc - V), np.abs(U) - 0.395)
        paint(d_grin - 0.020, ink, 1.0)
        paint(d_grin, white, 1.0)
        paint(np.maximum(d_grin, V - (bot_arc + 0.042)), silver, 0.72)
        u_ch = np.clip(U, -0.12, 0.12)
        paint(np.hypot(U - u_ch, V - (-0.455 + u_ch * u_ch * 1.4)) - 0.010, ink, 0.75)

    elif expression == "deadpan":
        active_gaze = math.hypot(gx, gy) > 0.15
        for s in (-1.0, 1.0):
            ex = U - (s * 0.165 + gx * 0.042)
            ey = V - (0.235 + gy * 0.022)
            if active_gaze:
                paint(sd_seg_2d_np(ex, ey, -0.088, 0.018, 0.088, 0.018) - 0.018, ink, 1.0)
                paint(np.maximum(ellipse_sd(ex - gx * 0.035, ey - 0.020, 0.048, 0.052), ey - 0.018), ink, 1.0)
            else:
                paint(ellipse_sd(ex, ey, 0.048, 0.106), ink, 1.0)
        draw_custom_brows(0.165, 0.38)
        u_s = np.clip(U, -0.28, 0.28)
        bar_hh = 0.022 + (np.abs(u_s) / 0.28) * 0.012
        paint(np.maximum(np.abs(V + 0.285) - bar_hh, np.abs(U) - 0.285), ink, 1.0)

    elif expression == "sleepy":
        for s in (-1.0, 1.0):
            ex = U - (s * 0.165 + gx * 0.036)
            ey = V - (0.215 + gy * 0.020)
            lid_slope = s * ex * 0.18
            paint(np.maximum(ellipse_sd(ex - gx * 0.025, ey - 0.015, 0.056, 0.068), ey - (0.015 + lid_slope)), ink, 1.0)
            paint(sd_seg_2d_np(ex, ey, -0.092, 0.015 - s * 0.016, 0.092, 0.015 + s * 0.016) - 0.018, ink, 1.0)
        draw_custom_brows(0.165, 0.35)
        u_e = np.clip(U, -0.095, 0.095)
        paint(np.hypot(U - u_e, V - (-0.215 - u_e * u_e * 3.8)) - 0.019, ink, 1.0)

    elif expression == "shocked":
        for s in (-1.0, 1.0):
            ex = U - (s * 0.160 + gx * 0.048)
            ey = V - (0.215 + gy * 0.032)
            paint(ellipse_sd(ex, ey, 0.052, 0.102), ink, 1.0)
            lx = U - s * 0.160
            paint(np.maximum(np.abs(V - (0.078 + lx * lx * 4.5)) - 0.010, np.abs(lx) - 0.055), ink, 0.85)
            if not bm or bm == "none":
                paint(np.maximum(np.abs(V - (0.375 - lx * lx * 5.0)) - 0.016, np.abs(lx) - 0.072), ink, 1.0)
        draw_custom_brows(0.160, 0.39)
        my = V + 0.365
        d_bell = np.maximum(ellipse_sd(U, my, 0.210, 0.245), -my)
        paint(d_bell - 0.014, ink, 1.0)
        d_teeth = np.maximum(np.maximum(d_bell + 0.022, my - 0.055), 0.012 - my)
        paint(d_teeth, white, 1.0)

    elif expression == "tears":
        for s in (-1.0, 1.0):
            tx = U - s * (0.205 + np.sin(V * 22.0) * 0.015)
            y_box = np.maximum(V - 0.14, -0.22 - V)
            w_tear = 0.016 + (0.036 - 0.016) * np.clip((0.14 - V) / 0.34, 0.0, 1.0)
            paint(np.maximum(np.abs(tx) - w_tear, y_box), tear_main, 0.95)
            paint(np.maximum(np.abs(tx + s * 0.008) - w_tear * 0.35, y_box), tear_glow, 0.85)
            paint(ellipse_sd(U - s * 0.22, V + 0.26, 0.022, 0.036), tear_main, 0.92)
            ex = U - (s * 0.155 + gx * 0.036)
            ey = V - (0.215 + gy * 0.020)
            paint(ellipse_sd(ex, ey, 0.052, 0.100), ink, 1.0)
        if not draw_custom_brows(0.155, 0.36):
            seg(-0.245, 0.320, -0.095, 0.395, 0.016)
            seg(0.095, 0.395, 0.245, 0.320, 0.016)
        u_f = np.clip(U, -0.23, 0.23)
        f_y = -0.275 - u_f * u_f * 1.45
        paint(np.hypot(U - u_f, V - f_y) - 0.068, ink, 1.0)

    elif expression in ("angry", "slam"):
        if not draw_custom_brows(0.185, 0.35):
            seg(-0.105, 0.375, 0.0, 0.185, 0.026)
            seg(0.0, 0.185, 0.105, 0.375, 0.026)
        for s in (-1.0, 1.0):
            ex = U - (s * 0.195 + gx * 0.032)
            ey = V - (0.205 + gy * 0.018)
            paint(ellipse_sd(ex, ey, 0.056, 0.048), ink, 1.0)
        u_a = np.clip(U, -0.28, 0.28)
        paint(np.hypot(U - u_a, V - (-0.340 + np.cos(u_a * 5.0) * 0.018)) - 0.020, ink, 1.0)
        fang_top = -0.145 - np.abs(U - 0.205) * 2.55
        d_fang = np.maximum(np.maximum(V - fang_top, -0.345 - V), np.maximum(0.115 - U, U - 0.265))
        paint(d_fang - 0.018, ink, 1.0)
        paint(d_fang, white, 1.0)

    elif expression == "dizzy":
        d_l = ellipse_sd(U + 0.115, V - 0.205, 0.115, 0.115)
        d_r = ellipse_sd(U - 0.125, V - 0.205, 0.105, 0.105)
        paint(np.minimum(d_l, d_r), ink, 1.0)
        paint(ellipse_sd(U + 0.085, V - 0.165, 0.028, 0.028), white, 1.0)
        paint(ellipse_sd(U - 0.105, V - 0.245, 0.026, 0.026), white, 1.0)
        draw_custom_brows(0.15, 0.39)
        u_d = np.clip(U, -0.26, 0.26)
        wv = -0.260 + np.sin(u_d * 13.5) * 0.024
        paint(np.hypot(U - u_d, V - wv) - 0.020, ink, 1.0)

    else:
        # Authentic Classic Roblox Smile (`:)` — 144075659): bold close-set tall vertical black pills + bold deep U-smile!
        for s in (-1.0, 1.0):
            ex = U - (s * 0.165 + gx * 0.045)
            ey = V - (0.245 + gy * 0.025)
            paint(ellipse_sd(ex, ey, 0.058, 0.132), ink, 1.0)
        draw_custom_brows(0.165, 0.43)
        u_s = np.clip(U, -0.340, 0.340)
        t_s = u_s / 0.340
        deep_u = -0.405 + np.power(np.abs(t_s), 2.15) * 0.315
        paint(np.hypot(U - u_s, V - deep_u) - 0.034, ink, 1.0)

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


# ---------------- Material Helpers ----------------
def make_smooth_plastic_mat(name, rgb, roughness=0.26, emission=0.0):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    col = rgb_lin(rgb)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.42
    if emission > 0.0 and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = col
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def make_textured_mat(name, img, roughness=0.30, extension="EXTEND"):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.extension = extension
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.36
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
    mix_node.inputs[6].default_value = rgb_lin(skin_rgb)  # A = skin color
    nt.links.new(tex.outputs["Alpha"], mix_node.inputs[0])  # Factor
    nt.links.new(tex.outputs["Color"], mix_node.inputs[7])  # B = decal color
    nt.links.new(mix_node.outputs[2], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.24
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.46
    return mat


# ---------------- True 3D Polygon Mesh Builders ----------------
def create_beveled_box_obj(name, size_xyz, bevel_w=0.011, split_front_back_uv=False, mat=None):
    # size_xyz in Blender axes (sx, sy, sz); front face is -Y in Blender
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
            segments=2,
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


def create_roblox_head_obj(name, ra=0.196, h=0.200, rb=0.086, bulge=0.014, mat=None):
    """True 3D polygon SpecialMesh (MeshType=Head) barrel-beveled cylinder with smooth cylindrical front UV."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    segs_u = 36
    # Build profile curve (r, z) from bottom center to top center
    profile = [(0.0, -h)]
    # Bottom fillet arc
    r_flat = ra - rb
    for i in range(7):
        ang = -math.pi * 0.5 + (i / 6.0) * (math.pi * 0.5)
        r = r_flat + rb * math.cos(ang)
        z = -(h - rb) + rb * math.sin(ang)
        yn = clamp(z / h, -1.0, 1.0)
        profile.append((r + bulge * (1.0 - yn * yn), z))
    # Barrel side wall with gentle swell
    for i in range(1, 7):
        t = i / 7.0
        z = mix(-(h - rb), (h - rb), t)
        yn = clamp(z / h, -1.0, 1.0)
        profile.append((ra + bulge * (1.0 - yn * yn), z))
    # Top fillet arc
    for i in range(7):
        ang = (i / 6.0) * (math.pi * 0.5)
        r = r_flat + rb * math.cos(ang)
        z = (h - rb) + rb * math.sin(ang)
        yn = clamp(z / h, -1.0, 1.0)
        profile.append((r + bulge * (1.0 - yn * yn), z))
    profile.append((0.0, h))

    rings = []
    v_bot = bm.verts.new((0.0, 0.0, -h))
    v_top = bm.verts.new((0.0, 0.0, h))
    for r, z in profile[1:-1]:
        ring = []
        for s in range(segs_u):
            # theta=0 faces -Y (front in Blender), +theta goes toward +X
            th = (s / segs_u) * math.tau
            x = r * math.sin(th)
            y = -r * math.cos(th)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    # Bottom cap fan
    for s in range(segs_u):
        s2 = (s + 1) % segs_u
        bm.faces.new((v_bot, rings[0][s2], rings[0][s]))
    # Side quads
    for ri in range(len(rings) - 1):
        for s in range(segs_u):
            s2 = (s + 1) % segs_u
            bm.faces.new((rings[ri][s], rings[ri][s2], rings[ri + 1][s2], rings[ri + 1][s]))
    # Top cap fan
    for s in range(segs_u):
        s2 = (s + 1) % segs_u
        bm.faces.new((v_top, rings[-1][s], rings[-1][s2]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            # Front is -Y -> authentic Roblox SpecialMesh front decal UV span (~+-46 deg azimuth, ~94% height)
            if co.y < -0.01:
                az = math.atan2(co.x, -co.y)
                u_norm = az / 0.84
                v_norm = co.z / (h * 0.955)
                loop[uv_layer].uv = (u_norm * 0.5 + 0.5, v_norm * 0.5 + 0.5)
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
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    # Low-poly faceted scalp helmet hugging crown & back (front hairline cleanly above eyes at z >= 0.148)
    segs = 18
    cap_rings = []
    levels = [
        (0.204, -0.02, 0.168),
        (0.212, 0.095, 0.068),
        (0.202, 0.172, 0.024),
        (0.148, 0.216, 0.008),
        (0.062, 0.230, 0.004),
    ]
    for r, z_back, z_front_lift in levels:
        ring = []
        for s in range(segs):
            th = (s / segs) * math.tau
            x = r * math.sin(th)
            y = -r * math.cos(th) - 0.006
            front_w = clamp((math.cos(th) + 0.25) / 1.25, 0.0, 1.0)
            z = z_back + (front_w ** 0.85) * z_front_lift
            ring.append(bm.verts.new((x, y, z)))
        cap_rings.append(ring)

    v_crown = bm.verts.new((0.0, -0.008, 0.236))
    for ri in range(len(cap_rings) - 1):
        for s in range(segs):
            s2 = (s + 1) % segs
            bm.faces.new((cap_rings[ri][s], cap_rings[ri][s2], cap_rings[ri + 1][s2], cap_rings[ri + 1][s]))
    for s in range(segs):
        s2 = (s + 1) % segs
        bm.faces.new((v_crown, cap_rings[-1][s], cap_rings[-1][s2]))

    if style == "bacon":
        # Authentic Roblox Pal Hair ("Bacon Hair", ref 63690008):
        # Voluminous wide curved golden-chestnut bacon strips parted off-center, arching boldly UP over crown & draping DOWN around both sides of cheeks!
        arched_strips = [
            # Front-left thick curved bacon strip parting cleanly from center-top & sweeping down left temple
            ([(-0.006, 0.232, 0.14), (-0.115, 0.258, 0.195), (-0.21, 0.185, 0.175), (-0.24, 0.03, 0.13)], [0.050, 0.058, 0.054, 0.026], [0.026, 0.034, 0.028, 0.012], (0, 0.3, 1)),
            # Front-right thick curved bacon strip parting cleanly from center-top & sweeping down right temple
            ([(0.006, 0.235, 0.14), (0.125, 0.262, 0.195), (0.22, 0.185, 0.165), (0.25, 0.02, 0.12)], [0.052, 0.060, 0.056, 0.026], [0.026, 0.034, 0.028, 0.012], (0, 0.3, 1)),
            # Outer-left wide flaring bacon wave arching over ear & down cheek side
            ([(-0.07, 0.235, 0.04), (-0.22, 0.258, 0.05), (-0.29, 0.148, 0.04), (-0.27, -0.04, 0.04)], [0.050, 0.064, 0.058, 0.026], [0.026, 0.034, 0.030, 0.012], (-1, 0.2, 0.2)),
            # Outer-right wide flaring bacon wave arching over ear & down cheek side
            ([(0.07, 0.235, 0.04), (0.22, 0.258, 0.05), (0.29, 0.148, 0.04), (0.27, -0.04, 0.04)], [0.050, 0.064, 0.058, 0.026], [0.026, 0.034, 0.030, 0.012], (1, 0.2, 0.2)),
            # Crown swept-back wavy bacon strips giving iconic fluffy top volume
            ([(-0.10, 0.218, 0.09), (-0.14, 0.298, -0.02), (-0.21, 0.218, -0.17), (-0.23, 0.02, -0.19)], [0.054, 0.066, 0.058, 0.028], [0.028, 0.036, 0.030, 0.014], (-0.4, 0.8, -0.2)),
            ([(0.00, 0.228, 0.11), (0.01, 0.310, -0.02), (0.00, 0.228, -0.20), (0.00, -0.04, -0.22)], [0.060, 0.074, 0.066, 0.032], [0.030, 0.040, 0.032, 0.014], (0, 0.8, -0.4)),
            ([(0.10, 0.218, 0.09), (0.14, 0.298, -0.02), (0.21, 0.218, -0.17), (0.23, 0.02, -0.19)], [0.054, 0.066, 0.058, 0.028], [0.028, 0.036, 0.030, 0.014], (0.4, 0.8, -0.2)),
        ]
        for pts, ws, ts, ref in arched_strips:
            add_arched_hair_strip(bm, pts, ws, ts, ref)
        blades = []
    elif style == "pigtails":
        blades = [
            ((-0.02, 0.215, 0.11), (-0.17, 0.135, 0.218), 0.058, 0.008, 0.028, 0.007, (-0.2, 0.2, 1)),
            ((0.02, 0.215, 0.11), (0.17, 0.135, 0.218), 0.058, 0.008, 0.028, 0.007, (0.2, 0.2, 1)),
            ((-0.195, 0.14, 0.04), (-0.218, -0.04, 0.085), 0.036, 0.006, 0.018, 0.006, (-1, 0, 0.2)),
            ((0.195, 0.14, 0.04), (0.218, -0.04, 0.085), 0.036, 0.006, 0.018, 0.006, (1, 0, 0.2)),
            ((-0.21, 0.12, -0.02), (-0.35, -0.18, -0.02), 0.066, 0.010, 0.042, 0.010, (-0.8, 0, 0.6)),
            ((-0.21, 0.11, -0.04), (-0.39, -0.14, -0.09), 0.054, 0.009, 0.036, 0.009, (-0.8, 0, -0.6)),
            ((0.21, 0.12, -0.02), (0.35, -0.18, -0.02), 0.066, 0.010, 0.042, 0.010, (0.8, 0, 0.6)),
            ((0.21, 0.11, -0.04), (0.39, -0.14, -0.09), 0.054, 0.009, 0.036, 0.009, (0.8, 0, -0.6)),
        ]
    else:  # messy UGC / Brown Charmer-style swept volume hair (rich side-swept loft, clean above eyes!)
        arched_strips = [
            ([(-0.18, 0.210, 0.06), (-0.06, 0.278, 0.15), (0.10, 0.228, 0.21), (0.20, 0.148, 0.20)], [0.048, 0.064, 0.056, 0.016], [0.024, 0.034, 0.028, 0.008], (0, 0.3, 1)),
            ([(-0.14, 0.225, 0.02), (0.02, 0.296, 0.05), (0.18, 0.258, -0.05), (0.23, 0.125, -0.14)], [0.056, 0.072, 0.062, 0.022], [0.028, 0.038, 0.032, 0.010], (0.1, 1, 0.1)),
            ([(-0.20, 0.185, 0.02), (-0.24, 0.115, 0.06), (-0.22, 0.005, 0.06)], [0.042, 0.044, 0.014], [0.022, 0.022, 0.008], (-1, 0, 0.2)),
            ([(0.20, 0.185, 0.02), (0.24, 0.115, 0.06), (0.22, 0.005, 0.06)], [0.042, 0.044, 0.014], [0.022, 0.022, 0.008], (1, 0, 0.2)),
        ]
        for pts, ws, ts, ref in arched_strips:
            add_arched_hair_strip(bm, pts, ws, ts, ref)
        blades = [
            ((-0.14, 0.218, 0.10), (-0.01, 0.142, 0.228), 0.056, 0.008, 0.026, 0.007, (0, 0.25, 1)),
            ((-0.12, 0.09, -0.16), (-0.16, -0.07, -0.22), 0.056, 0.010, 0.026, 0.008, (-0.3, 0, -1)),
            ((0.12, 0.09, -0.16), (0.16, -0.07, -0.22), 0.056, 0.010, 0.026, 0.008, (0.3, 0, -1)),
        ]

    for a, b, w1, w2, t1, t2, ref in blades:
        add_hair_blade(bm, a, b, w1, w2, t1, t2, ref)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = False  # crisp low-poly Roblox UGC hair facets!

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(make_smooth_plastic_mat(f"{name}_mat", hair_color, roughness=0.38))
    return obj


def create_hat_obj(name, hat_type, parent):
    objs = []
    if hat_type in ("cap_red", "cap_navy"):
        col = [220, 38, 38] if hat_type == "cap_red" else [28, 54, 126]
        brim_col = col if hat_type == "cap_red" else [15, 23, 42]
        m_dome = make_smooth_plastic_mat(f"{name}_dome", col, 0.30)
        m_brim = make_smooth_plastic_mat(f"{name}_brim", brim_col, 0.24)

        # Dome (upper half of barrel head scaled up)
        mesh = bpy.data.meshes.new(f"{name}_dome_m")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=14, radius=0.224)
        for v in list(bm.verts):
            if v.co.z < -0.015:
                v.co.z = -0.015
            else:
                v.co.z *= 0.66
        bm.to_mesh(mesh)
        bm.free()
        for p in mesh.polygons:
            p.use_smooth = True
        dome = bpy.data.objects.new(f"{name}_dome", mesh)
        bpy.context.collection.objects.link(dome)
        dome.data.materials.append(m_dome)
        dome.parent = parent
        dome.location = (0.0, 0.005, 0.108)
        objs.append(dome)

        # Curved rounded baseball visor brim extending along -Y (matching real Roblox Cap 48474313)
        b_mesh = bpy.data.meshes.new(f"{name}_brim_m")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=0.205, radius2=0.205, depth=0.020)
        for v in bm.verts:
            if v.co.y > 0.02:
                v.co.y = 0.02
            else:
                v.co.y *= 1.48
                v.co.z -= (v.co.x * v.co.x) * 0.45
        bm.to_mesh(b_mesh)
        bm.free()
        for p in b_mesh.polygons:
            p.use_smooth = True
        brim = bpy.data.objects.new(f"{name}_brim", b_mesh)
        bpy.context.collection.objects.link(brim)
        brim.data.materials.append(m_brim)
        brim.parent = parent
        brim.location = (0.0, -0.06, 0.118)
        brim.rotation_euler = (-0.10, 0.0, 0.0)
        objs.append(brim)

        if hat_type == "cap_navy":
            badge = create_beveled_box_obj(f"{name}_badge", (0.052, 0.018, 0.056), 0.005, False, make_smooth_plastic_mat(f"{name}_gold", [250, 204, 21], 0.16))
            badge.parent = parent
            badge.location = (0.0, -0.222, 0.170)
            objs.append(badge)

    elif hat_type == "hardhat_yellow":
        mat = make_smooth_plastic_mat(f"{name}_mat", [244, 192, 24], 0.20)
        mesh = bpy.data.meshes.new(f"{name}_dome_m")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=14, radius=0.228)
        for v in list(bm.verts):
            if v.co.z < -0.015:
                v.co.z = -0.015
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
        dome.location = (0.0, 0.0, 0.122)
        objs.append(dome)

        ridge = create_beveled_box_obj(f"{name}_ridge", (0.058, 0.36, 0.040), 0.008, False, mat)
        ridge.parent = parent
        ridge.location = (0.0, 0.0, 0.256)
        objs.append(ridge)

        mesh_b = bpy.data.meshes.new(f"{name}_brim_m")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=0.256, radius2=0.252, depth=0.020)
        bm.to_mesh(mesh_b)
        bm.free()
        brim = bpy.data.objects.new(f"{name}_brim", mesh_b)
        bpy.context.collection.objects.link(brim)
        brim.data.materials.append(mat)
        brim.parent = parent
        brim.location = (0.0, -0.036, 0.115)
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

    bevel_w = 0.001 if drift_mode == "minecraft-voxel" else 0.005

    # 1. Torso (2.0 x 2.0 x 1.0 studs = 0.68 x 0.34 x 0.68)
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

    # 2. Head seated flush on torso — sleek slightly tall SpecialMesh Head matching real Roblox R6 proportions!
    head_pivot = bpy.data.objects.new(f"{name}_head_pivot", None)
    bpy.context.collection.objects.link(head_pivot)
    head_pivot.parent = waist
    head_pivot.location = (0.0, 0.0, 0.888)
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
        head_obj = create_roblox_head_obj(f"{name}_head", ra=0.184, h=0.210, rb=0.054, bulge=0.006, mat=head_mat)
    head_obj.parent = head_pivot

    # Hair & Hats
    if drift_mode == "none":
        if pal.get("hairColor") and pal.get("hairStyle", "bald") != "bald":
            hair_obj = create_hair_obj(f"{name}_hair", pal["hairStyle"], pal["hairColor"])
            hair_obj.parent = head_pivot
        if pal.get("hat"):
            create_hat_obj(f"{name}_hat", pal["hat"], head_pivot)

    # 3. Left & Right Arms (exact flush 1.0 x 2.0 x 1.0 studs)
    arm_img = generate_arm_texture(theme, pal)
    arm_mat = make_textured_mat(f"{name}_arm_mat", arm_img, roughness=0.30)
    for side, s_label in ((-1, "L"), (1, "R")):
        pitch = float(cfg.get("armLPitch" if side < 0 else "armRPitch", -0.08))
        a_roll = float(cfg.get("armLRoll" if side < 0 else "armRRoll", 0.0))
        elb = float(cfg.get("elbowLPitch" if side < 0 else "elbowRPitch", 0.0))

        sh = bpy.data.objects.new(f"{name}_sh_{s_label}", None)
        bpy.context.collection.objects.link(sh)
        sh.parent = waist
        sh.location = (side * 0.510, 0.0, 0.52)
        # Positive pitch swings arm forward (-Y in Blender) -> negative X rotation in Blender!
        # Outward abduction for side=+1 rotates around +Y (SDF -Z) -> negative Y in Blender
        sh.rotation_euler = Euler((-pitch, -side * a_roll, 0.0), "XYZ")

        if is_r15:
            up_arm = create_beveled_box_obj(f"{name}_uparm_{s_label}", (0.332, 0.332, 0.332), bevel_w, False, arm_mat)
            up_arm.parent = sh
            up_arm.location = (0.0, 0.0, -0.008)
            elb_piv = bpy.data.objects.new(f"{name}_elb_{s_label}", None)
            bpy.context.collection.objects.link(elb_piv)
            elb_piv.parent = sh
            elb_piv.location = (0.0, 0.0, -0.18)
            elb_piv.rotation_euler = Euler((-elb, 0.0, 0.0), "XYZ")
            lo_arm = create_beveled_box_obj(f"{name}_loarm_{s_label}", (0.328, 0.328, 0.332), bevel_w, False, make_smooth_plastic_mat(f"{name}_hand_{s_label}", pal["skin"], 0.28))
            lo_arm.parent = elb_piv
            lo_arm.location = (0.0, 0.0, -0.172)
        else:
            arm_obj = create_beveled_box_obj(f"{name}_arm_{s_label}", (0.332, 0.332, 0.68), bevel_w, False, arm_mat)
            arm_obj.parent = sh
            arm_obj.location = (0.0, 0.0, -0.18)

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
            up_leg = create_beveled_box_obj(f"{name}_upleg_{s_label}", (0.334, 0.334, 0.332), bevel_w, True, leg_mat)
            up_leg.parent = hip
            up_leg.location = (0.0, 0.0, -0.168)
            kn_piv = bpy.data.objects.new(f"{name}_knee_{s_label}", None)
            bpy.context.collection.objects.link(kn_piv)
            kn_piv.parent = hip
            kn_piv.location = (0.0, 0.0, -0.34)
            kn_piv.rotation_euler = Euler((-knee, 0.0, 0.0), "XYZ")
            lo_leg = create_beveled_box_obj(f"{name}_loleg_{s_label}", (0.332, 0.332, 0.332), bevel_w, True, leg_mat)
            lo_leg.parent = kn_piv
            lo_leg.location = (0.0, 0.0, -0.172)
        else:
            leg_obj = create_beveled_box_obj(f"{name}_leg_{s_label}", (0.334, 0.334, 0.68), bevel_w, True, leg_mat)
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
    bg.inputs["Strength"].default_value = 1.05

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

    # Key Sunlight (authentic 3-tone Roblox R6 thumbnail shading: crisp top/front/side contrast + clean floor shadow)
    sun_d = bpy.data.lights.new("KeySun", type="SUN")
    sun_d.energy = 2.05
    sun_d.angle = math.radians(6.5)
    sun_d.color = (1.0, 0.99, 0.97)
    sun = bpy.data.objects.new("KeySun", sun_d)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = Euler((math.radians(46), math.radians(-12), math.radians(-42)), "XYZ")

    # Gentle cool side fill so shaded faces stay readable while preserving 3D planar separation
    fill_d = bpy.data.lights.new("FillArea", type="AREA")
    fill_d.energy = 22.0
    fill_d.size = 3.2
    fill_d.color = (0.88, 0.94, 1.0)
    fill = bpy.data.objects.new("FillArea", fill_d)
    bpy.context.collection.objects.link(fill)
    fill.location = to_bl(-2.2, 1.2, 3.2)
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
    m_wall = make_smooth_plastic_mat("SubWall", [226, 232, 240], 0.40)
    m_trim = make_smooth_plastic_mat("SubTrim", [100, 116, 139], 0.32)
    m_win = make_smooth_plastic_mat("SubWin", [125, 211, 252], 0.10, emission=0.35)
    m_seat = make_smooth_plastic_mat("SubSeat", [20, 184, 166], 0.25)
    m_bar = make_smooth_plastic_mat("SubBar", [203, 213, 225], 0.16)
    m_strap = make_smooth_plastic_mat("SubStrap", [245, 158, 11], 0.24)

    # Rear carriage wall at SDF z=-1.12 -> Blender y=+1.12
    wall = create_beveled_box_obj("SubWall", (5.6, 0.12, 3.0), 0.01, False, m_wall)
    wall.location = to_bl(0.0, 0.45, -1.12)
    for wx in (-1.25, 0.0, 1.25):
        frame = create_beveled_box_obj(f"SubWinF_{wx}", (1.02, 0.06, 0.72), 0.015, False, m_trim)
        frame.location = to_bl(wx, 0.62, -1.04)
        glass = create_beveled_box_obj(f"SubWinG_{wx}", (0.90, 0.04, 0.60), 0.008, False, m_win)
        glass.location = to_bl(wx, 0.62, -1.02)

    # Teal commuter bench on right & left
    for sx, tag in ((0.62, "R"), (-0.92, "L")):
        cush = create_beveled_box_obj(f"SubSeat_{tag}", (0.76, 0.56, 0.12), 0.018, False, m_seat)
        cush.location = to_bl(sx, -0.42, -0.78)
        back = create_beveled_box_obj(f"SubBack_{tag}", (0.76, 0.12, 0.56), 0.018, False, m_seat)
        back.location = to_bl(sx, -0.10, -1.00)
        base = create_beveled_box_obj(f"SubBase_{tag}", (0.68, 0.48, 0.36), 0.01, False, m_trim)
        base.location = to_bl(sx, -0.66, -0.78)

    # Overhead rail & amber straps (shadow-free so ceiling rails don't dump dark blotches onto character faces)
    rail = create_beveled_box_obj("SubRail", (4.8, 0.04, 0.04), 0.008, False, m_bar)
    rail.location = to_bl(0.0, 1.38, 0.04)
    rail.visible_shadow = False
    for hx in (-0.72, 0.0, 0.72):
        cord = create_beveled_box_obj(f"StrapC_{hx}", (0.024, 0.024, 0.24), 0.005, False, m_trim)
        cord.location = to_bl(hx, 1.24, 0.04)
        cord.visible_shadow = False
        ring = create_beveled_box_obj(f"StrapH_{hx}", (0.16, 0.036, 0.11), 0.012, False, m_strap)
        ring.location = to_bl(hx, 1.07, 0.04)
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
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    bpy.context.scene.render.filepath = os.path.abspath(out_path)
    bpy.ops.render.render(write_still=True)


# ---------------- Mode 1: Showcase & Library Panels ----------------
def render_showcase(raw_dir, res_scale=1.0, samples=16):
    os.makedirs(raw_dir, exist_ok=True)

    def run_single(fname, w, h, avatar_cfg, ro, ta, fov=1.95, floor=True):
        clear_scene()
        setup_render_engine(samples)
        setup_studio_world_and_lights()
        if floor:
            build_studio_floor()
        build_avatar("hero", avatar_cfg)
        setup_camera(ro, ta, fov, int(w * res_scale), int(h * res_scale))
        render_still(os.path.join(raw_dir, fname))

    # 3-View Turnaround
    for fname, yaw in [("turn_front.png", 0.0), ("turn_3q.png", 0.68), ("turn_side.png", 1.52)]:
        run_single(fname, 420, 520, dict(yaw=yaw, hasMug=True, theme="theo", expression="smile"), (0, 0.22, 2.75), (0, 0.04, 0), 1.95)

    # 6 Classic Avatars
    classic = [
        ("avatar_noob.png", "noob", "r6", "smile", False),
        ("avatar_guest.png", "guest", "r6", "grin", False),
        ("avatar_bacon.png", "bacon", "r6", "smile", False),
        ("avatar_builderman.png", "builderman", "r6", "smirk", False),
        ("avatar_obby.png", "obby", "r6", "grin", False),
        ("avatar_theo.png", "theo", "r6", "smile", True),
    ]
    for fname, thm, rig, expr, mug in classic:
        run_single(
            fname, 260, 340,
            dict(yaw=0.32, rig=rig, armLPitch=-0.22, armRPitch=-0.42, theme=thm, expression=expr, hasMug=mug),
            (0, 0.24, 2.72), (0, 0.05, 0), 1.95
        )

    # 10 Classic Faces Atlas (including authentic Chill & Man Face!)
    for fname, expr in [
        ("face_smile.png", "smile"), ("face_chill.png", "chill"),
        ("face_man.png", "man_face"), ("face_smirk.png", "smirk"),
        ("face_grin.png", "grin"), ("face_deadpan.png", "deadpan"),
        ("face_shocked.png", "shocked"), ("face_tears.png", "tears"),
        ("face_angry.png", "angry"), ("face_dizzy.png", "dizzy"),
    ]:
        run_single(fname, 220, 220, dict(yaw=0.12, theme="noob", expression=expr), (0, 0.72, 1.24), (0, 0.71, 0), 1.95, floor=False)

    # R15 Showcase Avatar (Y2K articulated knees/elbows)
    run_single(
        "avatar_y2k_r15.png", 360, 460,
        dict(yaw=0.34, rig="r15", armLPitch=-0.28, armRPitch=-0.62, armLRoll=0.08, armRRoll=0.08, elbowRPitch=0.52, kneeLPitch=0.12, theme="y2k", expression="smirk"),
        (0, 0.22, 2.72), (0, 0.04, 0), 1.95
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
        waist_pitch = -0.28 * rt
        arm_l, arm_r = 1.45 * rt, 1.35 * rt
        roll_l, roll_r = 0.16 * rt, 0.16 * rt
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
    ro, ta, fov = [0.0, 0.36, 3.18], [0.0, 0.10, 0.0], float(cam.get("fov", 1.9))
    if preset == "close_up":
        ro, ta = [0.0, 0.46, 2.32], [0.0, 0.28, 0.08]
    elif preset == "push_in":
        ro = [0.0, mix(0.42, 0.38, phase), mix(3.25, 2.52, phase)]
        ta = [0.0, 0.16, 0.05]
    elif preset == "pull_out":
        ro = [0.0, mix(0.38, 0.44, phase), mix(2.55, 3.48, phase)]
        ta = [0.0, 0.12, 0.0]
    elif preset in ("wide_two_shot", "wide_aisle"):
        ro, ta = [0.0, 0.42, 3.68], [0.0, 0.08, 0.0]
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
            setup_studio_world_and_lights((71, 85, 105), (148, 163, 184))
            build_studio_floor(-0.86, (82, 96, 118), (70, 84, 106))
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
