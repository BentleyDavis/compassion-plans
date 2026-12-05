#!/usr/bin/env python3
"""Build Compassion Plans favicons from the square logo (heart only, no text)."""

from __future__ import annotations

import io
import re
import struct
import subprocess
import tempfile
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
ICONS = ASSETS / "icons"
SOURCE = ASSETS / "cover-source-youtube-998.png"
SHOTS = Path("/workspace/compassion-plans-shots")

NAVY = (0, 46, 124, 255)
NAVY_HEX = "#002E7C"
# Connected-component indices of the letters "Compassion Plans" (and the i-dot).
LETTER_COMPS = set(range(1, 16)) | {28}
# Tiny crumbs at the arrow tip stay with the main stroke.
ARROW_COMPS = {29, 31, 32}


def is_navy(c):
    r, g, b = c[:3]
    return r < 80 and g < 120 and b > 80 and b > r + 30 and b > g


def connected_components(im_rgb):
    w, h = im_rgb.size
    pix = im_rgb.load()
    visited = [[False] * w for _ in range(h)]
    comps = []
    for y in range(h):
        for x in range(w):
            if visited[y][x] or not is_navy(pix[x, y]):
                continue
            q = deque([(x, y)])
            visited[y][x] = True
            pts = []
            minx = maxx = x
            miny = maxy = y
            while q:
                cx, cy = q.popleft()
                pts.append((cx, cy))
                if cx < minx:
                    minx = cx
                if cy < miny:
                    miny = cy
                if cx > maxx:
                    maxx = cx
                if cy > maxy:
                    maxy = cy
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx] and is_navy(pix[nx, ny]):
                        visited[ny][nx] = True
                        q.append((nx, ny))
            comps.append((len(pts), minx, miny, maxx, maxy, pts))
    comps.sort(reverse=True)
    return comps


def split_masks(im_rgb):
    w, h = im_rgb.size
    comps = connected_components(im_rgb)
    if not comps:
        raise SystemExit("No navy components found in logo")
    keep = Image.new("L", (w, h), 0)
    main = Image.new("L", (w, h), 0)
    dashes = Image.new("L", (w, h), 0)
    kp, mp, dp = keep.load(), main.load(), dashes.load()
    for i, c in enumerate(comps):
        if i in LETTER_COMPS:
            continue
        target = mp if (i == 0 or i in ARROW_COMPS) else dp
        for x, y in c[5]:
            kp[x, y] = 255
            target[x, y] = 255
    return keep, main, dashes


def bbox(mask, pad=0):
    box = mask.getbbox()
    if box is None:
        raise SystemExit("Empty heart mask")
    l, t, r, b = box
    w, h = mask.size
    return (max(0, l - pad), max(0, t - pad), min(w, r + pad), min(h, b + pad))


def dilate(mask, radius):
    if radius <= 0:
        return mask
    out = mask
    left = radius
    while left > 0:
        step = min(left, 6)
        out = out.filter(ImageFilter.MaxFilter(step * 2 + 1))
        left -= step
    return out


def heart_rgba(mask, pad=8):
    soft = mask.filter(ImageFilter.GaussianBlur(0.7))
    box = bbox(mask, pad=pad)
    crop = soft.crop(box)
    out = Image.new("RGBA", crop.size, (0, 0, 0, 0))
    navy = Image.new("RGBA", crop.size, NAVY)
    return Image.composite(navy, out, crop)


def compose_icon(
    main_mask,
    dash_mask,
    size,
    *,
    padding,
    dilate_main,
    dilate_dash,
    rounded=False,
    radius_ratio=0.22,
    opaque=True,
):
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255 if opaque else 0))
    if rounded:
        draw = ImageDraw.Draw(canvas)
        rad = max(1, int(round(size * radius_ratio)))
        draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=rad, fill=(255, 255, 255, 255))

    work_m = dilate(main_mask, dilate_main)
    work_d = dilate(dash_mask, dilate_dash)
    work = Image.composite(work_d, work_m, work_d)
    work = work.filter(ImageFilter.GaussianBlur(0.4 if size <= 48 else 0.8))

    box = bbox(work, pad=0)
    crop = work.crop(box)
    cw, ch = crop.size
    inner = max(1, size - 2 * padding)
    scale = min(inner / cw, inner / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    if size <= 48:
        hi = 8
        crop_hi = crop.resize((nw * hi, nh * hi), Image.Resampling.BILINEAR)
        crop_r = crop_hi.resize((nw, nh), Image.Resampling.BOX)
    else:
        crop_r = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    x = (size - nw) // 2
    y = (size - nh) // 2
    colored = Image.new("RGBA", (nw, nh), NAVY)
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    layer.paste(colored, (x, y), crop_r)
    return Image.alpha_composite(canvas, layer)


def save_ico(path, images):
    entries = []
    payloads = []
    offset = 6 + 16 * len(images)
    for im in images:
        buf = io.BytesIO()
        im.convert("RGBA").save(buf, format="PNG")
        data = buf.getvalue()
        w, h = im.size
        entries.append((w if w < 256 else 0, h if h < 256 else 0, 0, 0, 1, 32, len(data), offset))
        payloads.append(data)
        offset += len(data)
    out = io.BytesIO()
    out.write(struct.pack("<HHH", 0, 1, len(entries)))
    for e in entries:
        out.write(struct.pack("<BBBBHHII", *e))
    for p in payloads:
        out.write(p)
    path.write_bytes(out.getvalue())


def potrace_svg(mask):
    box = bbox(mask, pad=16)
    crop = mask.crop(box)
    # Mild blur before tracing so curves aren't pixel-stairsteps.
    scaled = crop.resize((crop.width * 4, crop.height * 4), Image.Resampling.NEAREST)
    scaled = scaled.filter(ImageFilter.GaussianBlur(1.2)).point(lambda v: 255 if v >= 128 else 0)
    fig = Image.new("L", scaled.size, 255)
    fig.paste(0, mask=scaled)
    with tempfile.TemporaryDirectory() as td:
        pbm = Path(td) / "heart.pbm"
        raw_svg = Path(td) / "heart.svg"
        fig.convert("1").save(pbm)
        subprocess.check_call(
            [
                "potrace",
                "-s",
                "--alphamax",
                "1.334",
                "-t",
                "3",
                "-O",
                "0.6",
                "-o",
                str(raw_svg),
                str(pbm),
            ]
        )
        text = raw_svg.read_text()
    if text.count("<path") < 2 or "l0 -" in text[:800] and "9780 0" in text:
        # background-rectangle trace, not usable
        return None
    return text, scaled.size


def wrap_favicon_svg(potrace_svg_text, src_size, dest=32, padding=4, radius=7):
    vb = re.search(r'viewBox="([^"]+)"', potrace_svg_text)
    inner_xml = re.search(r"<svg[^>]*>(.*)</svg>", potrace_svg_text, re.S)
    if not vb or not inner_xml:
        return None
    body = inner_xml.group(1)
    body = re.sub(r'fill="#[0-9a-fA-F]+"', f'fill="{NAVY_HEX}"', body)
    body = body.replace('fill="#000000"', f'fill="{NAVY_HEX}"')
    sw, sh = src_size
    inner = dest - 2 * padding
    scale = min(inner / sw, inner / sh)
    nw, nh = sw * scale, sh * scale
    x = (dest - nw) / 2
    y = (dest - nh) / 2
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dest} {dest}" role="img" aria-label="Compassion Plans">
  <rect width="{dest}" height="{dest}" rx="{radius}" fill="#ffffff"/>
  <svg x="{x:.3f}" y="{y:.3f}" width="{nw:.3f}" height="{nh:.3f}" viewBox="{vb.group(1)}" overflow="visible">
    {body.strip()}
  </svg>
</svg>
'''


def preview_sheet(icons):
    gap = 24
    label_h = 28
    section_pad = 32
    small = [(l, im) for l, im in icons if im.size[0] < 400]
    large = [(l, im) for l, im in icons if im.size[0] >= 400]

    def row_width(ims):
        if not ims:
            return 700
        return sum(im.size[0] for im in ims) + gap * (len(ims) + 1)

    def row_height(ims):
        if not ims:
            return 0
        return max(im.size[1] for im in ims) + label_h + gap

    w = max(row_width([im for _, im in small]), row_width([im for _, im in large]), 900)
    h_section = 28 + row_height([im for _, im in small]) + row_height([im for _, im in large]) + section_pad
    canvas_h = h_section * 2
    canvas = Image.new("RGB", (w, canvas_h), (230, 232, 236))
    draw = ImageDraw.Draw(canvas)

    def paint_section(y0, bg, fg, title, border):
        draw.rectangle((0, y0, w, y0 + h_section), fill=bg)
        draw.text((gap, y0 + 10), title, fill=fg)
        y = y0 + 36
        x = gap
        for label, im in small:
            canvas.paste(im, (x, y), im if im.mode == "RGBA" else None)
            iw, ih = im.size
            draw.rectangle((x - 1, y - 1, x + iw, y + ih), outline=border)
            draw.text((x, y + ih + 4), f"{label}", fill=fg)
            x += iw + gap
        y2 = y + row_height([im for _, im in small])
        x = gap
        for label, im in large:
            canvas.paste(im, (x, y2), im if im.mode == "RGBA" else None)
            iw, ih = im.size
            draw.rectangle((x - 1, y2 - 1, x + iw, y2 + ih), outline=border)
            draw.text((x, y2 + ih + 4), f"{label}", fill=fg)

    paint_section(0, (245, 246, 248), (20, 20, 20), "Light tab / page — icons at actual size (16/32 also shown zoomed)", (200, 202, 208))
    paint_section(h_section, (32, 33, 36), (230, 230, 230), "Dark tab / page — icons at actual size (16/32 also shown zoomed)", (70, 72, 78))
    return canvas


def main():
    ICONS.mkdir(parents=True, exist_ok=True)
    src = Image.open(SOURCE).convert("RGB")
    keep, main, dashes = split_masks(src)
    heart_img = heart_rgba(keep, pad=8)
    heart_path = ASSETS / "favicon-heart.png"
    heart_img.save(heart_path)
    print(f"wrote {heart_path} {heart_img.size}")

    box = bbox(keep, pad=8)
    main_t = main.crop(box)
    dash_t = dashes.crop(box)

    def make(size, padding, dm, dd, rounded, opaque):
        return compose_icon(
            main_t,
            dash_t,
            size,
            padding=padding,
            dilate_main=dm,
            dilate_dash=dd,
            rounded=rounded,
            opaque=opaque,
        )

    # Small sizes: modest main-stroke thicken, extra thicken on the dashes so
    # the open right half still reads. Large sizes keep original proportions.
    ico16 = make(16, 2, 6, 14, True, True)
    png32 = make(32, 3, 3, 10, True, False)
    ico32 = make(32, 3, 3, 10, True, True)
    ico48 = make(48, 5, 4, 8, True, True)
    apple = make(180, 18, 0, 0, False, True)
    i192 = make(192, 19, 0, 0, False, True)
    i512 = make(512, 48, 0, 0, False, True)

    png32.save(ICONS / "favicon-32x32.png")
    apple.save(ICONS / "apple-touch-icon.png")
    i192.save(ICONS / "icon-192.png")
    i512.save(ICONS / "icon-512.png")
    save_ico(ICONS / "favicon.ico", [ico16, ico32, ico48])
    print(f"wrote ico {(ICONS / 'favicon.ico').stat().st_size} bytes")

    traced = potrace_svg(keep)
    if traced:
        text, src_size = traced
        wrapped = wrap_favicon_svg(text, src_size, dest=32, padding=4, radius=7)
        if wrapped and wrapped.count("<path") >= 2:
            (ICONS / "favicon.svg").write_text(wrapped)
            print("wrote favicon.svg", (ICONS / "favicon.svg").stat().st_size)
            qa_svg = Path("/tmp/cp-logo/view/favicon-svg-32.png")
            subprocess.check_call(["rsvg-convert", "-w", "256", str(ICONS / "favicon.svg"), "-o", str(qa_svg)])
        else:
            print("SVG wrap failed; not writing favicon.svg")
            if (ICONS / "favicon.svg").exists():
                (ICONS / "favicon.svg").unlink()
    else:
        print("potrace unusable; not writing favicon.svg")
        if (ICONS / "favicon.svg").exists():
            (ICONS / "favicon.svg").unlink()

    icons_preview = [
        ("16 @1x", ico16),
        ("32 @1x", png32),
        ("16 @8x", ico16.resize((128, 128), Image.Resampling.NEAREST)),
        ("32 @4x", png32.resize((128, 128), Image.Resampling.NEAREST)),
        ("48 @1x", ico48),
        ("180 apple-touch", apple),
        ("192", i192),
        ("512", i512),
    ]
    SHOTS.mkdir(parents=True, exist_ok=True)
    sheet = preview_sheet(icons_preview)
    out_preview = SHOTS / "favicon-preview.png"
    sheet.save(out_preview)
    print(f"preview {out_preview} {sheet.size}")
    ico16.resize((128, 128), Image.Resampling.NEAREST).save("/tmp/cp-logo/view/qa-16-8x.png")
    png32.resize((128, 128), Image.Resampling.NEAREST).save("/tmp/cp-logo/view/qa-32-4x.png")
    apple.save("/tmp/cp-logo/view/qa-180.png")


if __name__ == "__main__":
    main()
