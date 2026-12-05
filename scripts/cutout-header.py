#!/usr/bin/env python3
"""Make transparent header art from assets/header-source.png.

Flood-fills near-white from the edges (and enclosed logo interiors) so
teeth, glasses, and other whites inside the photo stay opaque. A 2px
choke plus interior-color bleed removes the white matte around the
portrait. Logo strokes are rebuilt as a pure navy (or pale cyan) color
with alpha from the original luminance, so no white remains in the line
art. Writes:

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

T_HARD = 22.0
T_INTERIOR = 24.0
CHOKE_PX = 2
FEATHER_PX = 2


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


def dilate(mask: np.ndarray, radius: int = 1) -> np.ndarray:
    out = mask.copy()
    for _ in range(radius):
        pad = np.pad(out, 1, constant_values=False)
        out = np.zeros_like(out)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                out |= pad[1 + dy : 1 + dy + mask.shape[0], 1 + dx : 1 + dx + mask.shape[1]]
    return out


def erode(mask: np.ndarray, radius: int = 1) -> np.ndarray:
    out = mask.copy()
    for _ in range(radius):
        pad = np.pad(out, 1, constant_values=False)
        acc = np.ones_like(out)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                acc &= pad[1 + dy : 1 + dy + mask.shape[0], 1 + dx : 1 + dx + mask.shape[1]]
        out = acc
    return out


def background_mask(rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgb.shape
    dist = white_dist(rgb)
    hard = dist < T_HARD
    bg = flood(hard, edge_seeds(h, w, hard))
    remaining = (dist < T_INTERIOR) & ~bg
    for comp in connected_components(remaining):
        ys, xs = np.where(comp)
        if ys.size < 30:
            continue
        cx, cy = float(xs.mean()), float(ys.mean())
        in_logo = (xs.max() < 280) or (xs.min() > 760)
        if in_logo and not (220 <= cx <= 720 and 0 <= cy <= 250):
            bg |= comp
    return bg


def logo_and_photo_masks(fg: np.ndarray, rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Split foreground into logo ink vs the portrait."""
    h, w = fg.shape
    r, g, b = rgb[..., 0].astype(np.int16), rgb[..., 1].astype(np.int16), rgb[..., 2].astype(np.int16)
    logo_ink = fg & (b > r + 15) & (b > g + 5) & (r < 180)
    # The 1-2px navy ledge under the arms is part of the portrait, not the logo.
    logo_ink[h - 3 :, :] = False
    photo = flood(fg & ~logo_ink, [(80, 350), (200, 300), (270, 200)])
    logo = fg & ~photo
    return logo, photo


def navy_white_t(rgb: np.ndarray) -> np.ndarray:
    span = WHITE - NAVY
    t = ((rgb.astype(np.float32) - NAVY) * span).sum(axis=2) / float((span ** 2).sum())
    return np.clip(t, 0.0, 1.0)


def rebuild_logo(rgb: np.ndarray, logo: np.ndarray, stroke: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Pure stroke color, alpha from how far the pixel is from white.

    Construction lines (lighter blues) become the same stroke at lower
    alpha, so they stay visible but carry no white in their RGB.
    """
    t = navy_white_t(rgb)
    # t=0 (pure navy) → alpha 1; t=1 (white) → 0. Boost mid-tones a little
    # so pale construction lines don't vanish.
    alpha = np.clip((1.0 - t) / 0.72, 0.0, 1.0)
    color = np.zeros_like(rgb, dtype=np.float32)
    a = np.zeros(rgb.shape[:2], dtype=np.float32)
    color[logo] = stroke
    a[logo] = alpha[logo]
    return color, a


def choke_and_bleed(
    rgb: np.ndarray,
    region: np.ndarray,
    choke: int = CHOKE_PX,
    feather: int = FEATHER_PX,
    protect_bottom: bool = False,
) -> tuple[np.ndarray, np.ndarray]:
    """Discard a contaminated outer ring, then bleed interior color outward."""
    h, w, _ = rgb.shape
    core = erode(region, choke)
    if protect_bottom:
        # Keep the last rows so the arms still meet the nav and the
        # underside of the hands is not chewed by the choke.
        keep = max(choke, 6)
        core[h - keep :, :] = region[h - keep :, :]
        core = core & region

    color = np.zeros_like(rgb, dtype=np.float32)
    alpha = np.zeros((h, w), dtype=np.float32)
    color[core] = rgb[core]
    alpha[core] = 1.0

    if not core.any():
        return color, alpha

    # Paint core colors outward, one ring at a time, with declining alpha.
    filled = core.copy()
    for step in range(1, feather + 1):
        ring = dilate(filled, 1) & ~filled & region
        if not ring.any():
            break
        acc = np.zeros((h, w, 3), dtype=np.float32)
        wgt = np.zeros((h, w), dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                shifted_fill = np.zeros_like(filled)
                shifted_col = np.zeros_like(color)
                ys = slice(max(0, dy), min(h, h + dy))
                xs = slice(max(0, dx), min(w, w + dx))
                yd = slice(max(0, -dy), min(h, h - dy))
                xd = slice(max(0, -dx), min(w, w - dx))
                # filled neighbor at (y+dy, x+dx) contributes to (y, x)
                shifted_fill[yd, xd] = filled[ys, xs]
                shifted_col[yd, xd] = color[ys, xs]
                take = ring & shifted_fill
                acc[take] += shifted_col[take]
                wgt[take] += 1.0
        ok = ring & (wgt > 0)
        color[ok] = acc[ok] / wgt[ok][..., None]
        # Bleed back toward the original silhouette with clean core color.
        # Outer ring stays partly opaque so the edge is soft, not a white halo.
        alpha[ok] = 1.0 - 0.45 * (step / feather)
        filled |= ok

    return color, alpha


def cutout(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Return (light_rgba, dark_rgba) uint8 images."""
    bg = background_mask(rgb)
    fg = ~bg
    logo, photo = logo_and_photo_masks(fg, rgb)

    light_rgb = rgb.astype(np.float32)
    light_a = np.zeros(rgb.shape[:2], dtype=np.float32)
    dark_rgb = rgb.astype(np.float32)
    dark_a = np.zeros(rgb.shape[:2], dtype=np.float32)

    p_col, p_a = choke_and_bleed(rgb, photo, protect_bottom=True)
    light_rgb[photo] = p_col[photo]
    light_a[photo] = p_a[photo]
    dark_rgb[photo] = p_col[photo]
    dark_a[photo] = p_a[photo]

    l_col, l_a = rebuild_logo(rgb, logo, NAVY)
    d_col, d_a = rebuild_logo(rgb, logo, DARK_STROKE)
    light_rgb[logo] = l_col[logo]
    light_a[logo] = l_a[logo]
    dark_rgb[logo] = d_col[logo]
    dark_a[logo] = d_a[logo]

    def pack(col, a):
        out = np.zeros(rgb.shape[:2] + (4,), dtype=np.uint8)
        out[..., :3] = np.clip(np.round(col), 0, 255).astype(np.uint8)
        out[..., 3] = np.clip(np.round(a * 255.0), 0, 255).astype(np.uint8)
        # Fully transparent pixels should not keep leftover color.
        out[out[..., 3] == 0, :3] = 0
        return out

    return pack(light_rgb, light_a), pack(dark_rgb, dark_a)


def main() -> None:
    src = Image.open(SRC).convert("RGBA")
    rgb = np.array(src)[..., :3]
    light, dark = cutout(rgb)
    Image.fromarray(light, "RGBA").save(OUT_LIGHT, optimize=True)
    Image.fromarray(dark, "RGBA").save(OUT_DARK, optimize=True)
    print(
        f"wrote {OUT_LIGHT.relative_to(ROOT)} and {OUT_DARK.relative_to(ROOT)} "
        f"(transparent={(light[..., 3] == 0).sum()} px, "
        f"opaque={(light[..., 3] == 255).sum()} px, "
        f"fringe={((light[..., 3] > 0) & (light[..., 3] < 255)).sum()} px)"
    )


if __name__ == "__main__":
    main()
