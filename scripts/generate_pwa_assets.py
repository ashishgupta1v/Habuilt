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


def render_og_image(width: int = 1200, height: int = 630) -> Image.Image:
    """Generate Calm Ivory (#F7F8F2) + Charcoal (#0C110D) + Lime (#D9F27A) Open Graph card."""
    img = Image.new("RGBA", (width, height), IVORY)
    draw = ImageDraw.Draw(img)

    # Outer calm hairline frame
    draw.rounded_rectangle([36, 36, width - 36, height - 36], radius=32, fill=(255, 255, 255, 255), outline=(218, 224, 212, 255), width=2)

    # Top lime bar accent
    draw.rounded_rectangle([96, 92, 232, 102], radius=5, fill=LIME)

    # Brand mark (84x84 rounded square)
    badge = render_standard_icon(84, include_border=True)
    img.paste(badge, (96, 132), badge)

    def load_font(size: int, bold: bool = False):
        candidates = (
            ["C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
            if bold
            else ["C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
        )
        for path in candidates:
            if os.path.exists(path):
                return ImageFont.truetype(path, size)
        return ImageFont.load_default()

    font_title = load_font(76, bold=True)
    font_sub = load_font(31, bold=False)
    font_pill = load_font(24, bold=True)
    font_foot = load_font(24, bold=False)

    draw.text((204, 130), "Habuilt", fill=CHARCOAL, font=font_title)
    draw.text((96, 256), "Keep today's list, set a reminder, review your week", fill=SUBTEXT, font=font_sub)
    draw.text((96, 298), "on Sunday, and spend points in your reward shop.", fill=SUBTEXT, font=font_sub)

    # Four calm navigation pills matching the product path
    pills = [
        ("Today", True),
        ("Habits", False),
        ("Rewards", False),
        ("Review", False),
    ]
    px = 96
    py = 396
    for label, active in pills:
        box = draw.textbbox((0, 0), label, font=font_pill)
        tw = box[2] - box[0]
        pw = tw + 56
        ph = 54
        fill = LIME if active else IVORY
        outline = LIME if active else (218, 224, 212, 255)
        draw.rounded_rectangle([px, py, px + pw, py + ph], radius=27, fill=fill, outline=outline, width=2)
        draw.text((px + 28, py + 12), label, fill=CHARCOAL, font=font_pill)
        px += pw + 18

    draw.text((96, 514), "habuilt.com", fill=SUBTEXT, font=font_foot)
    return img.convert("RGB")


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
    render_og_image().save(os.path.join(PUBLIC_DIR, "og-image.png"), "PNG", optimize=True)
    print(f"  created {os.path.join(PUBLIC_DIR, 'og-image.png')}")
    print("Done.")


if __name__ == "__main__":
    main()
