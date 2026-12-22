#!/usr/bin/env python3
"""Generate the Sage Control brand assets.

Visual language is inherited from Sage (apps/sage-mobile): a dark indigo field,
concentric rings, and a glowing white core. Sage Control adds orbital nodes on
the rings — it is a control plane for a fleet of agents, not a single assistant.

Palette (Sage design-system "aurora" stops):
    auroraIndigo #3D2B8F · auroraBlue #5060F5 · auroraViolet #6E59FF
    auroraLift   #8B7BFF · auroraSky  #A8C2FF

Two silhouettes are produced from the same field:
  • full-bleed, OPAQUE, edge-to-edge  → the iOS app icon (Apple masks the
    corners itself and REJECTS any alpha channel, so this is saved as RGB)
  • squircle with a transparent margin → macOS .icns / splash mark, reads
    correctly on both light and dark backgrounds

Supersampled 4x for clean edges.

Usage:
    python3 branding/make-logo.py                # macOS squircle -> branding/sagecontrol-1024.png
    python3 branding/make-logo.py ios   OUT.png  # full-bleed opaque iOS icon
    python3 branding/make-logo.py mark  OUT.png  # squircle mark (transparent margin)
    python3 branding/make-logo.py mono  OUT.png  # white monochrome glyph (transparent)
    python3 branding/make-logo.py all            # regenerate every app asset in place
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SIZE = 1024
SS = 4  # supersample factor
N = SIZE * SS

# Sage aurora stops
INDIGO = np.array([0x3D, 0x2B, 0x8F], dtype=float)
VIOLET = np.array([0x6E, 0x59, 0xFF], dtype=float)
SKY = np.array([0xA8, 0xC2, 0xFF], dtype=float)
DEEP = np.array([0x0C, 0x0A, 0x24], dtype=float)  # near-black indigo, matches Sage icon corners
WHITE = np.array([255.0, 255.0, 255.0])

# Geometry, in units of the full 1024 canvas
MARGIN = 0.085          # transparent margin around the squircle
SQUIRCLE_N = 5.0        # Apple-ish superellipse exponent
RING_RADII = [0.155, 0.225, 0.295, 0.365]
CORE_R = 0.062
NODE_R = 0.0165
# (ring index, angle degrees) for the orbital nodes
NODES = [(0, -55.0), (1, 145.0), (2, 40.0), (3, -140.0)]

# Paths
HERE = Path(__file__).parent
APP_IMAGES = HERE.parent / "packages" / "happy-app" / "sources" / "assets" / "images"


def radial(cx: float, cy: float) -> np.ndarray:
    """Distance field from a point, in canvas units (0..1)."""
    ys, xs = np.mgrid[0:N, 0:N].astype(np.float32)
    xs = xs / N - cx
    ys = ys / N - cy
    return np.sqrt(xs * xs + ys * ys)


def build_field() -> np.ndarray:
    """The full-colour Sage Control field: indigo core → near-black edges,
    violet bloom, four sky rings, four orbital nodes, glowing white core.
    Returns an (N, N, 3) float array in 0..255. Edge-to-edge and opaque."""
    dist = radial(0.5, 0.5)

    # --- background field: deep indigo core fading to near-black at the edges
    t = np.clip(dist / 0.62, 0.0, 1.0)[..., None]
    rgb = INDIGO * (1.0 - t) + DEEP * t

    # --- violet bloom behind the core
    bloom = np.exp(-((dist / 0.145) ** 2))[..., None]
    rgb = rgb + (VIOLET - rgb) * (bloom * 0.85)

    # --- concentric rings
    for r in RING_RADII:
        band = np.exp(-(((dist - r) / 0.0022) ** 2))
        strength = 0.30 * (1.0 - (r - RING_RADII[0]) / (RING_RADII[-1] - RING_RADII[0]) * 0.55)
        rgb = rgb + (SKY - rgb) * (band * strength)[..., None]

    # --- orbital nodes: Sage Control's addition (a fleet under one plane)
    for ring_i, deg in NODES:
        r = RING_RADII[ring_i]
        a = np.radians(deg)
        nd = radial(0.5 + r * np.cos(a), 0.5 + r * np.sin(a))
        halo = np.exp(-((nd / (NODE_R * 2.6)) ** 2))
        rgb = rgb + (SKY - rgb) * (halo * 0.55)[..., None]
        solid = np.clip((NODE_R - nd) / (0.9 / N * SS * 2 + 1e-6), 0.0, 1.0)
        rgb = rgb + (WHITE - rgb) * (solid * 0.92)[..., None]

    # --- glowing white core
    glow = np.exp(-((dist / (CORE_R * 1.9)) ** 2))
    rgb = rgb + (WHITE - rgb) * (glow * 0.80)[..., None]
    core = np.clip((CORE_R - dist) * N / SS / 1.6, 0.0, 1.0)
    rgb = rgb + (WHITE - rgb) * core[..., None]

    return np.clip(rgb, 0, 255)


def squircle_alpha() -> np.ndarray:
    """Superellipse alpha mask with a transparent margin (0..255)."""
    ys, xs = np.mgrid[0:N, 0:N].astype(np.float32)
    u = np.abs((xs / N - 0.5) / (0.5 - MARGIN))
    v = np.abs((ys / N - 0.5) / (0.5 - MARGIN))
    se = u**SQUIRCLE_N + v**SQUIRCLE_N
    return np.clip((1.0 - se) * (N / 90.0), 0.0, 1.0) * 255.0


def _downsize(img: Image.Image) -> Image.Image:
    img = img.resize((SIZE, SIZE), Image.LANCZOS)
    return img.filter(ImageFilter.SMOOTH)


def render_ios(out: Path) -> None:
    """Full-bleed OPAQUE icon (RGB, no alpha) — the iOS app icon."""
    rgb = build_field()
    img = Image.fromarray(rgb.astype(np.uint8), mode="RGB")
    img = _downsize(img)
    img.save(out)
    print(f"wrote {out} ({img.size[0]}x{img.size[1]}, RGB/opaque)")


def render_mark(out: Path) -> None:
    """Squircle mark with transparent margin (RGBA) — macOS / splash."""
    rgb = build_field()
    alpha = squircle_alpha()
    img = Image.fromarray(
        np.dstack([rgb.astype(np.uint8), alpha.astype(np.uint8)]), mode="RGBA"
    )
    img = _downsize(img)
    img.save(out)
    print(f"wrote {out} ({img.size[0]}x{img.size[1]}, RGBA/squircle)")


def render_mono(out: Path, size: int = SIZE) -> None:
    """White monochrome glyph on transparent — Android monochrome / iOS
    notification tint. Rings + nodes + a solid core, pure white, alpha-shaped."""
    dist = radial(0.5, 0.5)
    alpha = np.zeros((N, N), dtype=float)

    for r in RING_RADII:
        band = np.exp(-(((dist - r) / 0.0026) ** 2))
        alpha = np.maximum(alpha, band * 0.85)
    for ring_i, deg in NODES:
        r = RING_RADII[ring_i]
        a = np.radians(deg)
        nd = radial(0.5 + r * np.cos(a), 0.5 + r * np.sin(a))
        solid = np.clip((NODE_R * 1.15 - nd) / (0.9 / N * SS * 2 + 1e-6), 0.0, 1.0)
        alpha = np.maximum(alpha, solid)
    core = np.clip((CORE_R - dist) * N / SS / 1.6, 0.0, 1.0)
    alpha = np.maximum(alpha, core)

    white = np.full((N, N, 3), 255.0)
    img = Image.fromarray(
        np.dstack([white.astype(np.uint8), (np.clip(alpha, 0, 1) * 255).astype(np.uint8)]),
        mode="RGBA",
    )
    img = img.resize((size, size), Image.LANCZOS).filter(ImageFilter.SMOOTH)
    img.save(out)
    print(f"wrote {out} ({img.size[0]}x{img.size[1]}, white/mono)")


def render_all() -> None:
    """Regenerate every app asset in place from the single mark."""
    APP_IMAGES.mkdir(parents=True, exist_ok=True)
    # macOS / brand reference squircle
    render_mark(HERE / "sagecontrol-1024.png")
    # iOS app icon — full-bleed, opaque, no alpha
    render_ios(APP_IMAGES / "icon.png")
    # web favicon — the mark reads fine at tab size
    render_ios(APP_IMAGES / "favicon.png")
    # splash mark — squircle disc, legible on light AND dark backgrounds
    render_mark(APP_IMAGES / "splash-icon.png")
    # Android (deferred, but keep Happy's pixel-art from leaking through)
    render_mark(APP_IMAGES / "icon-adaptive.png")
    render_mono(APP_IMAGES / "icon-monochrome.png")
    render_mark(APP_IMAGES / "splash-android-light.png")
    render_mark(APP_IMAGES / "splash-android-dark.png")
    # Notification glyph (Android status bar — pure white silhouette)
    render_mono(APP_IMAGES / "icon-notification.png", size=512)


def main() -> None:
    mode = sys.argv[1] if len(sys.argv) > 1 else "macos"
    if mode == "all":
        render_all()
        return
    if mode in ("macos", "mark"):
        out = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "sagecontrol-1024.png"
        render_mark(out)
        return
    if mode == "ios":
        out = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "sagecontrol-ios-1024.png"
        render_ios(out)
        return
    if mode == "mono":
        out = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "sagecontrol-mono-1024.png"
        render_mono(out)
        return
    # Back-compat: `make-logo.py some/out.png` still emits the squircle mark.
    render_mark(Path(mode))


if __name__ == "__main__":
    main()
