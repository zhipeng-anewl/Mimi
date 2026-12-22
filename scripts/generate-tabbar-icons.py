"""Generate monochrome placeholder tabBar icons for the Mimi miniprogram.

Run from the repository root when the tabBar icon set needs to be regenerated:

    python scripts/generate-tabbar-icons.py

Output: miniprogram/assets/tabbar/{home,orders,profile}[-active].png (81x81, transparent).
Replace these placeholders with design assets before release; keep the same file names
and 81x81 size so app.json keeps working.
"""

from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 81
SCALE = 4
CANVAS = SIZE * SCALE
OUT_DIR = Path(__file__).resolve().parent.parent / "miniprogram" / "assets" / "tabbar"

COLORS = {
    "": (125, 114, 102, 255),        # #7D7266 normal
    "-active": (255, 122, 0, 255),     # #FF7A00 selected
}


def draw_home(draw: ImageDraw.ImageDraw) -> None:
    draw.polygon([(40, 152), (162, 46), (284, 152)], fill=255)
    draw.rounded_rectangle([70, 140, 254, 272], radius=26, fill=255)
    draw.rounded_rectangle([134, 204, 190, 274], radius=14, fill=0)


def draw_orders(draw: ImageDraw.ImageDraw) -> None:
    draw.rounded_rectangle([62, 48, 262, 276], radius=30, fill=255)
    for top in (100, 156, 212):
        draw.rounded_rectangle([96, top, 228, top + 26], radius=13, fill=0)


def draw_profile(draw: ImageDraw.ImageDraw) -> None:
    draw.ellipse([110, 44, 214, 148], fill=255)
    draw.ellipse([52, 172, 272, 340], fill=255)


ICONS = {
    "home": draw_home,
    "orders": draw_orders,
    "profile": draw_profile,
}


def build(painter) -> Image.Image:
    mask = Image.new("L", (CANVAS, CANVAS), 0)
    painter(ImageDraw.Draw(mask))
    return mask.resize((SIZE, SIZE), Image.LANCZOS)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for name, painter in ICONS.items():
        alpha = build(painter)

        for suffix, color in COLORS.items():
            icon = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
            icon.paste(Image.new("RGBA", (SIZE, SIZE), color), (0, 0), alpha)
            target = OUT_DIR / f"{name}{suffix}.png"
            icon.save(target, optimize=True)
            print(f"{target.name} {target.stat().st_size}B")


if __name__ == "__main__":
    main()
