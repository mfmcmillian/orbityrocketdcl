"""Turns the generated source images in art/source/ into the textures the game loads from public/.

Run from pc-mobile/:  python3 art/prepare_textures.py   (needs Pillow and numpy)
"""

from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "art" / "source"
TEXTURES = ROOT / "public" / "textures"
ICONS = ROOT / "public" / "icons"


def load(name: str) -> np.ndarray:
    return np.asarray(Image.open(SOURCE / f"{name}_src.jpg").convert("RGB"), dtype=np.float32) / 255


def save(pixels: np.ndarray, path: Path, size: tuple[int, int], quality: int = 84) -> None:
    image = Image.fromarray((np.clip(pixels, 0, 1) * 255).astype(np.uint8))
    image.resize(size, Image.LANCZOS).save(path, quality=quality, method=6)


def wrap_x(pixels: np.ndarray, blend: float = 0.14) -> np.ndarray:
    """Makes the left and right edges meet by cross-fading the last columns into the first ones."""
    width = pixels.shape[1]
    b = int(width * blend)
    out = pixels[:, : width - b].copy()
    t = np.linspace(0, 1, b)[None, :, None]
    out[:, :b] = pixels[:, width - b :] * (1 - t) + pixels[:, :b] * t
    return out


def wrap_y(pixels: np.ndarray, blend: float = 0.14) -> np.ndarray:
    return wrap_x(pixels.transpose(1, 0, 2), blend).transpose(1, 0, 2)


def calm_poles(pixels: np.ndarray, band: float = 0.1) -> np.ndarray:
    """Fades the top and bottom rows to their average colour so the pinch at a sphere's poles stays plain."""
    height = pixels.shape[0]
    b = int(height * band)
    out = pixels.copy()
    t = np.linspace(0, 1, b)[:, None, None] ** 0.7
    out[:b] = pixels[:b].mean(axis=(0, 1)) * (1 - t) + pixels[:b] * t
    out[height - b :] = pixels[height - b :].mean(axis=(0, 1)) * t[::-1] + pixels[height - b :] * (1 - t[::-1])
    return out


def planet(name: str, glow: str | None = None) -> None:
    pixels = load(f"planet_{name}")
    height = pixels.shape[0]
    crop = (height - pixels.shape[1] // 2) // 2
    surface = calm_poles(wrap_x(pixels[crop : height - crop]))
    save(surface, TEXTURES / f"planet_{name}.webp", (1024, 512))
    if glow is None:
        return
    r, g, b = surface[..., 0], surface[..., 1], surface[..., 2]
    if glow == "lava":
        mask = np.clip((r - 0.5) * 3, 0, 1) * np.clip((r - b) * 2.5, 0, 1)
    else:
        peak = surface.max(axis=2)
        mask = np.clip((peak - 0.55) * 3.2, 0, 1)
    save(surface * mask[..., None], TEXTURES / f"planet_{name}_glow.webp", (512, 256), 80)


def main() -> None:
    TEXTURES.mkdir(parents=True, exist_ok=True)
    ICONS.mkdir(parents=True, exist_ok=True)

    planet("lava", "lava")
    planet("alien", "bright")
    for name in ("ocean", "gas", "ice", "desert"):
        planet(name)

    save(wrap_y(wrap_x(load("rock"))), TEXTURES / "rock.webp", (512, 512))
    for name in ("blue", "crimson", "emerald"):
        save(load(f"nebula_{name}"), TEXTURES / f"nebula_{name}.webp", (1024, 1024), 80)

    icon = Image.open(SOURCE / "icon_src.jpg").convert("RGB")
    for size in (512, 192, 180, 48):
        icon.resize((size, size), Image.LANCZOS).save(ICONS / f"icon-{size}.png", optimize=True)


if __name__ == "__main__":
    main()
