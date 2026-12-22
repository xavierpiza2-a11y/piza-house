#!/usr/bin/env python3
"""Génère les icônes PWA Piza-House avec une vraie zone sûre.

Les logos sources sont très serrés dans leur cadre (bonnet, casque et
pizza touchent presque les bords). Les déclarer tels quels en
« maskable » faisait couper le P par les masques rond/squircle
d'Android, comme sur la capture de Xavier du 22 décembre 2026.

Principe : le logo complet est replacé, réduit, au centre d'un fond
dérivé de lui-même (flouté et assombri), avec des marges explicites :
- purpose=any      : logo à 84 % du cadre ;
- purpose=maskable : logo à 66 % du cadre, donc entièrement dans le
  cercle de zone sûre de 80 % exigé par les masques adaptatifs ;
- apple-touch      : logo à 78 % (masque arrondi iOS, moins sévère) ;
- favicon          : déclinaisons 64/32/16 depuis la version any.

Relancer ce script régénère toutes les icônes (classique + événements)
et les bandeaux d'écran de chargement dans public/splash/.
"""
from pathlib import Path
import shutil

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "public" / "icons"
SPLASH = ROOT / "public" / "splash"
IMAGES = ROOT / "src" / "assets" / "images" / "3d"

# thème -> (logo carré source, bandeau source)
THEMES = {
    "": ("logo-piza-house.webp", "logo-piza-house-banner.webp"),
    "noel": ("logo-piza-house-noel.webp", "logo-piza-house-noel-banner.webp"),
    "saint-valentin": ("logo-piza-house-saint-valentin.webp", "logo-piza-house-saint-valentin-banner.webp"),
    "paques": ("logo-piza-house-paques.webp", "logo-piza-house-paques-banner.webp"),
    "halloween": ("logo-piza-house-halloween.webp", "logo-piza-house-halloween-banner.webp"),
    "ete": ("logo-piza-house-ete.webp", "logo-piza-house-ete-banner.webp"),
    "anniversaire": ("logo-piza-house-anniversaire.webp", "logo-piza-house-anniversaire-banner.webp"),
}

ANY_SCALE = 0.84
MASKABLE_SCALE = 0.66
APPLE_SCALE = 0.78


def compose(source: Image.Image, size: int, scale: float) -> Image.Image:
    """Logo complet centré à `scale` du cadre, sur fond flouté assorti."""
    src = source.convert("RGB")
    # Fond : le même visuel en plein cadre, flouté et assombri, pour
    # que les marges prolongent l'image au lieu d'un aplat étranger.
    bg = src.resize((size, size), Image.LANCZOS)
    bg = bg.filter(ImageFilter.GaussianBlur(max(6, size // 28)))
    bg = ImageEnhance.Brightness(bg).enhance(0.62)
    bg = ImageEnhance.Color(bg).enhance(1.08)

    fg_size = max(1, round(size * scale))
    fg = src.resize((fg_size, fg_size), Image.LANCZOS)

    # Masque arrondi adouci : le logo reste entier, la jonction avec le
    # fond flouté est fondue au lieu d'un bord carré net.
    mask = Image.new("L", (fg_size, fg_size), 0)
    draw = ImageDraw.Draw(mask)
    radius = round(fg_size * 0.16)
    draw.rounded_rectangle([0, 0, fg_size - 1, fg_size - 1], radius=radius, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(1, size // 170)))

    # Halo doux sous le logo pour le détacher du fond.
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    shadow_mask = Image.new("L", (fg_size, fg_size), 0)
    ImageDraw.Draw(shadow_mask).rounded_rectangle(
        [0, 0, fg_size - 1, fg_size - 1], radius=radius, fill=150
    )
    shadow_mask = shadow_mask.filter(ImageFilter.GaussianBlur(max(4, size // 36)))
    offset = (size - fg_size) // 2
    shadow.paste((4, 2, 18), (offset, offset + max(2, size // 90)), shadow_mask)

    out = bg.convert("RGBA")
    out.alpha_composite(shadow)
    out.paste(fg, (offset, offset), mask)
    return out.convert("RGB")


def save(img: Image.Image, name: str) -> None:
    path = ICONS / name
    # Palette 256 couleurs : même rendu à l'œil, fichiers bien plus
    # légers pour l'installation PWA et le splash Android.
    if img.width >= 180:
        img = img.quantize(colors=256, method=Image.MEDIANCUT, dither=Image.FLOYDSTEINBERG)
    img.save(path, "PNG", optimize=True)
    print(f"{name}: {img.width}x{img.height}")


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    SPLASH.mkdir(parents=True, exist_ok=True)
    for theme, (logo_name, banner_name) in THEMES.items():
        source = Image.open(IMAGES / logo_name)
        suffix = f"-{theme}" if theme else ""
        for size in (192, 512):
            save(compose(source, size, ANY_SCALE), f"icon{suffix}-{size}.png")
            save(compose(source, size, MASKABLE_SCALE), f"icon{suffix}-maskable-{size}.png")
        save(compose(source, 180, APPLE_SCALE), f"apple-touch-icon{suffix}.png")
        # Bandeau d'écran de chargement (copie publique du bandeau app).
        shutil.copyfile(IMAGES / banner_name, SPLASH / f"banner{suffix}.webp")
        print(f"splash/banner{suffix}.webp")
    # Favicons navigateur depuis le logo classique « any ».
    classic = Image.open(IMAGES / THEMES[""][0])
    for size in (64, 32, 16):
        save(compose(classic, size, ANY_SCALE), f"favicon-{size}.png")


if __name__ == "__main__":
    main()
