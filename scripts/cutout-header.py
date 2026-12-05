#!/usr/bin/env python3
"""Make transparent header art from assets/header-source.png.

Flood-fills near-white from the edges (and enclosed logo interiors) so
teeth, glasses, and other whites inside the photo stay opaque. Edge
pixels are un-matted from the white background. Writes:

  assets/header.png       light-mode cutout (navy logo strokes)
  assets/header-dark.png  dark-mode cutout (pale logo strokes)
"""
from __future__ import annotations

from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "assets" / "header-source.png"
OUT_LIGHT = ROOT / "assets" / "header.png"
OUT_DARK = ROOT / "assets" / "header-dark.png"

NAVY = np.array([0, 46, 124], dtype=np.float32)
WHITE = np.array([255.0, 255.0, 255.0], dtype=np.float32)
# Pale cyan stroke that stays readable on the blueprint background.
DARK_STROKE = np.array([214, 236, 255], dtype=np.float32)

T_HARD = 18.0  # flood through pixels this close to white
T_SOFT = 55.0  # fringe width in color-distance, only next to background
# Anything this close to white inside a logo-zone component is interior fill.
T_INTERIOR = 22.0


def white_dist(rgb: np.ndarray) -> np.ndarray:
    return np.sqrt(((rgb.astype(np.float32) - 255.0) ** 2).sum(axis=2))


def flood(mask: np.ndarray, seeds) -> np.ndarray:
    """4-connected flood through `mask`, starting at `seeds` (list of (y, x))."""
    h, w = mask.shape
    vis = np.zeros((h, w), dtype=bool)
    q = deque()
    for y, x in seeds:
        if 0 <= y < h and 0 <= x < w and mask[y, x] and not vis[y, x]:
            vis[y, x] = True
            q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not vis[ny, nx]:
                vis[ny, nx] = True
                q.append((ny, nx))
    return vis


def edge_seeds(h: int, w: int, mask: np.ndarray):
    seeds = []
    for x in range(w):
        if mask[0, x]:
            seeds.append((0, x))
        if mask[h - 1, x]:
            seeds.append((h - 1, x))
    for y in range(h):
        if mask[y, 0]:
            seeds.append((y, 0))
        if mask[y, w - 1]:
            seeds.append((y, w - 1))
    return seeds


def connected_components(mask: np.ndarray):
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    comps = []
    ys, xs = np.where(mask)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if seen[y, x]:
            continue
        vis = flood(mask, [(y, x)])
        seen |= vis
        comps.append(vis)
    return comps


def unmatte_white(rgb: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Recover foreground color from pixels that were blended against white."""
    a = alpha.astype(np.float32) / 255.0
    out = rgb.astype(np.float32)
    m = a > 0.01
    # F = (C - (1-a)*W) / a
    for c in range(3):
        ch = out[..., c]
        ch[m] = (ch[m] - (1.0 - a[m]) * 255.0) / np.clip(a[m], 0.01, 1.0)
        out[..., c] = ch
    return np.clip(out, 0, 255)


def cutout(rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgb.shape
    dist = white_dist(rgb)
    hard = dist < T_HARD

    bg = flood(hard, edge_seeds(h, w, hard))

    # Punch enclosed near-white regions in the logo zones (heart interiors),
    # but never inside the portrait (teeth, glasses highlights).
    remaining = hard & ~bg
    for comp in connected_components(remaining):
        ys, xs = np.where(comp)
        if ys.size < 30:
            continue
        cx, cy = xs.mean(), ys.mean()
        in_logo = (xs.max() < 280) or (xs.min() > 760)
        # The portrait occupies the mid-left; skip anything whose centroid
        # sits in the face/torso column.
        if in_logo and not (220 <= cx <= 720 and 0 <= cy <= 250):
            bg |= comp

    # Soft fringe: pixels next to background that still look like a white matte.

    kernel_n = np.zeros_like(bg)
    kernel_n[1:] |= bg[:-1]
    kernel_n[:-1] |= bg[1:]
    kernel_n[:, 1:] |= bg[:, :-1]
    kernel_n[:, :-1] |= bg[:, 1:]
    # one more dilate so 2px antialiased ramps are covered
    dil = np.zeros_like(bg)
    dil[1:] |= kernel_n[:-1]
    dil[:-1] |= kernel_n[1:]
    dil[:, 1:] |= kernel_n[:, :-1]
    dil[:, :-1] |= kernel_n[:, 1:]
    fringe = dil & ~bg & (dist < T_SOFT)

    alpha = np.full((h, w), 255, dtype=np.float32)
    alpha[bg] = 0
    if fringe.any():
        # 0 at T_HARD, 255 at T_SOFT
        t = (dist[fringe] - T_HARD) / (T_SOFT - T_HARD)
        alpha[fringe] = np.clip(t, 0, 1) * 255.0

    rgb_u = unmatte_white(rgb, alpha)

    # Mid-tone logo AA is too far from white to enter the soft fringe, so it
    # would stay opaque and look like a light halo. Treat bluish pixels that
    # sit on the navy→white line (closer to navy than to the pale construction
    # strokes) as white-matted navy and recover a proper alpha.
    span = WHITE - NAVY
    span_len2 = float((span ** 2).sum())
    vec = rgb_u - NAVY
    t = (vec * span).sum(axis=2) / span_len2
    closest = NAVY + t[..., None] * span
    perp = np.sqrt(((rgb_u - closest) ** 2).sum(axis=2))
    r, g, bch = rgb_u[..., 0], rgb_u[..., 1], rgb_u[..., 2]
    bluish = (bch > r + 8) & (bch > g)
    logo_aa = (alpha > 0) & bluish & (t > 0.06) & (t < 0.55) & (perp < 18.0)
    if logo_aa.any():
        a_new = np.clip(1.0 - t[logo_aa], 0.0, 1.0)
        rgb_u[logo_aa] = NAVY
        alpha[logo_aa] = a_new * 255.0

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., :3] = np.clip(np.round(rgb_u), 0, 255).astype(np.uint8)
    out[..., 3] = np.clip(np.round(alpha), 0, 255).astype(np.uint8)
    return out


def photo_mask(cut: np.ndarray) -> np.ndarray:
    """Opaque photographic pixels (the person), excluding logo ink."""
    h, w, _ = cut.shape
    opaque = cut[..., 3] > 20
    rgb = cut[..., :3].astype(np.int16)
    # Logo ink: navy strokes and mid blue construction lines (more blue than
    # red/green, not skin, not dark shirt/hair).
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    logo_ink = opaque & (b > r + 15) & (b > g + 5) & (r < 180)
    # The 1-2px navy ledge under the arms is part of the portrait staging.
    logo_ink[h - 3 :, :] = False
    photo_seed_area = opaque & ~logo_ink
    # Seed at the face, which is reliably opaque skin.
    return flood(photo_seed_area, [(80, 350), (200, 300), (270, 200)])


def recolor_logo_for_dark(cut: np.ndarray) -> np.ndarray:
    out = cut.copy()
    photo = photo_mask(cut)
    rgb = cut[..., :3].astype(np.float32)
    a = cut[..., 3]
    logo = (a > 20) & ~photo

    # Blend factor along the navy→white axis (0 = navy stroke, 1 = white).
    span = WHITE - NAVY
    span_len2 = float((span ** 2).sum())
    t = ((rgb - NAVY) * span).sum(axis=2) / span_len2
    t = np.clip(t, 0.0, 1.0)
    mapped = (1.0 - t)[..., None] * DARK_STROKE + t[..., None] * WHITE
    # Only recolor pixels that are actually in the navy/construction family
    # (avoid shifting a stray photo pixel if the mask leaks).
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    bluish = (b > r + 8) & (b > g)
    apply = logo & bluish
    out_rgb = rgb.copy()
    out_rgb[apply] = mapped[apply]
    out[..., :3] = np.clip(np.round(out_rgb), 0, 255).astype(np.uint8)
    return out


def main() -> None:
    src = Image.open(SRC).convert("RGBA")
    rgb = np.array(src)[..., :3]
    light = cutout(rgb)
    dark = recolor_logo_for_dark(light)
    Image.fromarray(light, "RGBA").save(OUT_LIGHT, optimize=True)
    Image.fromarray(dark, "RGBA").save(OUT_DARK, optimize=True)
    photo = photo_mask(light)
    print(
        f"wrote {OUT_LIGHT.relative_to(ROOT)} and {OUT_DARK.relative_to(ROOT)} "
        f"(transparent={(light[..., 3] == 0).sum()} px, "
        f"opaque={(light[..., 3] == 255).sum()} px, "
        f"fringe={((light[..., 3] > 0) & (light[..., 3] < 255)).sum()} px, "
        f"photo={photo.sum()} px)"
    )


if __name__ == "__main__":
    main()
