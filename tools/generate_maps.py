"""
Generates the specular and normal maps from the diffuse texture.

    python tools/generate_maps.py            # uses textures/diffuse.png
    python tools/generate_maps.py --force    # overwrite existing maps

Requires: Pillow, numpy   (pip install pillow numpy)

- specular.png : normalized luminance of the diffuse texture (grayscale).
- normal.png   : tangent-space normal map from a Sobel filter applied to the
                 luminance (luminance is treated as a height map),
                 OpenGL convention: R = +X (right), G = +Y (up), B = +Z.

If textures/diffuse.png itself is missing, a procedural 512x512 placeholder
is written so the project still runs (replace it with a real texture).
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image

TEX_DIR = Path(__file__).resolve().parent.parent / "textures"

# How strong the relief is: bigger -> steeper normals.
NORMAL_STRENGTH = 4.0


def luminance(rgb: np.ndarray) -> np.ndarray:
    """Rec. 709 luma of an HxWx3 float image in [0, 1]."""
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def normalize01(a: np.ndarray) -> np.ndarray:
    lo, hi = float(a.min()), float(a.max())
    return (a - lo) / (hi - lo) if hi - lo > 1e-8 else np.zeros_like(a)


def sobel(h: np.ndarray):
    """Sobel derivatives dH/dx, dH/dy with wrap-around edges (tileable maps).
    y grows DOWN the image (row index)."""
    def s(dy, dx):
        return np.roll(np.roll(h, -dy, axis=0), -dx, axis=1)   # h[y+dy, x+dx]

    gx = (s(-1, 1) + 2 * s(0, 1) + s(1, 1)) - (s(-1, -1) + 2 * s(0, -1) + s(1, -1))
    gy = (s(1, -1) + 2 * s(1, 0) + s(1, 1)) - (s(-1, -1) + 2 * s(-1, 0) + s(-1, 1))
    return gx / 8.0, gy / 8.0


def make_specular(rgb: np.ndarray) -> Image.Image:
    spec = normalize01(luminance(rgb))
    return Image.fromarray((spec * 255 + 0.5).astype(np.uint8))


def make_normal(rgb: np.ndarray) -> Image.Image:
    height = normalize01(luminance(rgb))
    gx, gy = sobel(height)

    # Height field z = H(x, y): surface normal = (-dH/dx, -dH/dy, 1).
    # The image row index grows downward, but in OpenGL convention +Y (green)
    # points UP, so dH/dy_up = -gy  ->  ny = +gy.
    nx = -gx * NORMAL_STRENGTH
    ny = gy * NORMAL_STRENGTH
    nz = np.ones_like(height)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx, ny, nz], axis=-1) / length[..., None]

    # [-1, 1] -> [0, 255]
    return Image.fromarray(((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8))


def make_placeholder_diffuse(size: int = 512) -> Image.Image:
    """Procedural tileable 'shell' texture: bands along u + small cells."""
    y, x = np.mgrid[0:size, 0:size] / size          # in [0, 1)
    bands = 0.5 + 0.5 * np.sin(2 * np.pi * 8 * x)    # stripes along texU
    cells = 0.5 + 0.5 * np.sin(2 * np.pi * 16 * x) * np.sin(2 * np.pi * 16 * y)
    t = 0.55 * bands + 0.45 * cells
    c0 = np.array([0.45, 0.25, 0.10])                # dark brown
    c1 = np.array([0.98, 0.85, 0.60])                # light cream
    rgb = c0 + (c1 - c0) * t[..., None]
    return Image.fromarray((rgb * 255 + 0.5).astype(np.uint8))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="overwrite existing maps")
    args = ap.parse_args()

    TEX_DIR.mkdir(exist_ok=True)
    diffuse_path = TEX_DIR / "diffuse.png"
    if not diffuse_path.exists():
        make_placeholder_diffuse().save(diffuse_path)
        print(f"[warn] {diffuse_path} not found -> wrote a procedural placeholder")

    rgb = np.asarray(Image.open(diffuse_path).convert("RGB"), dtype=np.float64) / 255.0

    for name, maker in (("specular.png", make_specular), ("normal.png", make_normal)):
        path = TEX_DIR / name
        if path.exists() and not args.force:
            print(f"[skip] {path} already exists")
            continue
        maker(rgb).save(path)
        print(f"[ok]   {path}")


if __name__ == "__main__":
    main()
