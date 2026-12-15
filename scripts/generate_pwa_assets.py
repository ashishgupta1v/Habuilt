#!/usr/bin/env python3
"""
Habuilt Favicon & PWA Icon Pack Generator (Calm Charcoal + Lime Theme)
Generates multi-resolution favicon.ico, standard/maskable PWA icons,
Apple touch icons, and Calm Ivory iOS startup splash screens matching HabuiltLogo.vue.
"""

import os
import sys
from PIL import Image, ImageDraw, ImageFont

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
PUBLIC_ICONS_DIR = os.path.join(PUBLIC_DIR, "icons")

os.makedirs(PUBLIC_ICONS_DIR, exist_ok=True)

# Calm Habuilt Palette (mirrors HabuiltLogo.vue & tokens.css)
CHARCOAL = (12, 17, 13, 255)      # #0C110D
LIME = (217, 242, 122, 255)       # #D9F27A
IVORY = (247, 248, 242, 255)      # #F7F8F2
SUBTEXT = (75, 85, 77, 255)       # Muted charcoal


def draw_monogram(draw: ImageDraw.ImageDraw, canvas_size: int, scale: float = 1.0, offset_y: float = 0.0) -> None:
    unit = (canvas_size / 64.0) * scale
    ox = (canvas_size - 64.0 * unit) / 2.0
    oy = (canvas_size - 64.0 * unit) / 2.0 + (offset_y * unit)

    # Geometric 'H' from public/favicon.svg & HabuiltLogo.vue: M18 17h9v12h10V17h9v30h-9V37H27v10h-9z
    draw.rectangle([ox + 18 * unit, oy + 17 * unit, ox + 27 * unit, oy + 47 * unit], fill=LIME)
    draw.rectangle([ox + 37 * unit, oy + 17 * unit, ox + 46 * unit, oy + 47 * unit], fill=LIME)
    draw.rectangle([ox + 27 * unit, oy + 29 * unit, ox + 37 * unit, oy + 37 * unit], fill=LIME)

    # Accent dot: cx=50, cy=14, r=4.5
    dot_cx = ox + 50.0 * unit
    dot_cy = oy + 14.0 * unit
    dot_r = 4.5 * unit
    draw.ellipse([dot_cx - dot_r, dot_cy - dot_r, dot_cx + dot_r, dot_cy + dot_r], fill=LIME)


def render_standard_icon(target_size: int, include_border: bool = True) -> Image.Image:
    ss = max(256, target_size * 8)
    img = Image.new("RGBA", (ss, ss), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    unit = ss / 64.0
    margin = 2.0 * unit
    radius = 14.0 * unit
    stroke_w = max(1, round(1.5 * unit))

    draw.rounded_rectangle(
        [margin, margin, ss - margin, ss - margin],
        radius=radius,
        fill=CHARCOAL,
        outline=LIME if include_border else None,
        width=stroke_w if include_border else 0,
    )
    draw_monogram(draw, ss, scale=1.0)

    return img.resize((target_size, target_size), Image.Resampling.LANCZOS)


def render_maskable_icon(target_size: int) -> Image.Image:
    ss = max(512, target_size * 4)
    img = Image.new("RGBA", (ss, ss), CHARCOAL)
    draw = ImageDraw.Draw(img)
    # 72% scale stays well inside Android/W3C 80% safe circle
    draw_monogram(draw, ss, scale=0.72)

    return img.resize((target_size, target_size), Image.Resampling.LANCZOS)


def render_ios_splash_screen(width: int, height: int, is_tablet: bool = False) -> Image.Image:
    img = Image.new("RGBA", (width, height), IVORY)
    badge_size = int(min(width, height) * (0.18 if is_tablet else 0.24))
    badge_img = render_standard_icon(badge_size, include_border=True)

    bx = (width - badge_size) // 2
    by = (height - badge_size) // 2 - int(badge_size * 0.25)
    img.paste(badge_img, (bx, by), badge_img)

    draw = ImageDraw.Draw(img)
    title_text = "Habuilt"
    try:
        font_title = ImageFont.truetype("arial.ttf", int(badge_size * 0.26))
    except Exception:
        font_title = ImageFont.load_default()

    t_box = draw.textbbox((0, 0), title_text, font=font_title)
    tw = t_box[2] - t_box[0]
    tx = (width - tw) // 2
    ty = by + badge_size + int(badge_size * 0.22)
    draw.text((tx, ty), title_text, fill=CHARCOAL, font=font_title)

    return img


def main() -> None:
    print("Generating Calm Charcoal + Lime favicons and PWA icons...")

    # Multi-resolution favicon.ico (16x16, 32x32, 48x48)
    ico_master = render_standard_icon(256, include_border=True)
    ico_path = os.path.join(PUBLIC_DIR, "favicon.ico")
    ico_master.save(ico_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    print(f"  created {ico_path}")

    # Maskable PWA icons
    for size in [192, 512]:
        out_path = os.path.join(PUBLIC_ICONS_DIR, f"maskable-{size}x{size}.png")
        render_maskable_icon(size).save(out_path, "PNG", optimize=True)
        print(f"  created {out_path}")

    # Standard PWA icons
    for size in [72, 96, 128, 144, 152, 192, 384, 512]:
        out_path = os.path.join(PUBLIC_ICONS_DIR, f"icon-{size}x{size}.png")
        render_standard_icon(size, include_border=True).save(out_path, "PNG", optimize=True)
        print(f"  created {out_path}")

    # Apple touch icon (opaque full-bleed #0C110D so iOS squircle clipping never leaves dark edges)
    apple_icon = render_maskable_icon(180)
    for apple_path in [
        os.path.join(PUBLIC_ICONS_DIR, "apple-touch-icon.png"),
        os.path.join(PUBLIC_DIR, "apple-touch-icon.png"),
    ]:
        apple_icon.save(apple_path, "PNG", optimize=True)
        print(f"  created {apple_path}")

    # iOS splash screens
    render_ios_splash_screen(1170, 2532, is_tablet=False).save(
        os.path.join(PUBLIC_ICONS_DIR, "apple-splash-universal.png"), "PNG", optimize=True
    )
    render_ios_splash_screen(2048, 2732, is_tablet=True).save(
        os.path.join(PUBLIC_ICONS_DIR, "apple-splash-ipad.png"), "PNG", optimize=True
    )
    print("Done.")


if __name__ == "__main__":
    main()
