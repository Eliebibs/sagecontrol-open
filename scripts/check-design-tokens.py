#!/usr/bin/env python3
"""Design-system guard: no raw colours or magic motion in component code.

The design system lives in ONE place — packages/happy-app/sources/theme.ts.
Components must consume semantic tokens via
`useUnistyles()`, never inline hex / rgba / millisecond literals. This guard
enforces that mechanically.

It can't retroactively fix the legacy inline values in one pass, so it works
as a RATCHET: it counts three kinds of raw literal in product UI code and
fails if ANY count rises above its committed baseline. Every real token
adoption lowers a baseline; nobody can add a new raw value without the number
going up and the check going red.

    counted:
      rawHex       #RGB / #RRGGBB / #RRGGBBAA colour literals
      rawRgba      rgba( / rgb( colour literals
      rawDuration  `duration: <n>` (withTiming / Animated.timing / setOptions)
                   and Reanimated layout-animation `.duration(<n>)`

    python3 scripts/check-design-tokens.py            # verify (used in CI / test)
    python3 scripts/check-design-tokens.py --update   # re-baseline (after paying debt down)
    python3 scripts/check-design-tokens.py --list      # show every offending line

Scope: sources/{components,app,panes,modal} .ts/.tsx, excluding tests, the
theme source itself, dev-only screens, and generated files.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parent.parent
APP = REPO / "packages/happy-app/sources"
BASELINE = REPO / "scripts/.design-tokens-baseline.json"

SCAN_DIRS = ["components", "app", "panes", "modal"]
# The theme file and generated colour data are the sanctioned home for hex.
EXCLUDE_NAMES = {"theme.ts", "theme.gen.ts"}
EXCLUDE_SUFFIXES = (".spec.ts", ".spec.tsx", ".test.ts", ".test.tsx", ".json")

# Each counter: baseline key → (label, regex). Order is the report order.
COUNTERS: dict[str, tuple[str, re.Pattern[str]]] = {
    "maxRawHex": (
        "raw hex",
        re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b"),
    ),
    "maxRawRgba": (
        "raw rgba()/rgb()",
        re.compile(r"\brgba?\("),
    ),
    "maxRawDuration": (
        "raw duration",
        # `duration: 300` (object literal) or `.duration(300)` (layout anims).
        # A `duration: duration.slow` / `duration: CHEVRON` does not match.
        re.compile(r"\bduration:\s*\d+\b|\.duration\(\s*\d+\s*\)"),
    ),
}
LINE_COMMENT = re.compile(r"^\s*(//|\*)")

Hit = tuple[str, int, str]


def iter_files():
    for d in SCAN_DIRS:
        root = APP / d
        if not root.exists():
            continue
        for p in root.rglob("*.ts*"):
            if p.name in EXCLUDE_NAMES:
                continue
            if any(p.name.endswith(s) for s in EXCLUDE_SUFFIXES):
                continue
            # Dev-only palette/demo screens are colour showcases by nature —
            # not shipping surfaces. Exclude so the ratchet tracks real UI.
            if "/dev/" in p.as_posix():
                continue
            yield p


def scan() -> dict[str, list[Hit]]:
    hits: dict[str, list[Hit]] = {k: [] for k in COUNTERS}
    for p in iter_files():
        try:
            text = p.read_text()
        except Exception:
            continue
        rel = p.relative_to(REPO).as_posix()
        for i, line in enumerate(text.splitlines(), start=1):
            if LINE_COMMENT.match(line):
                continue
            for key, (_, rx) in COUNTERS.items():
                if rx.search(line):
                    hits[key].append((rel, i, line.strip()))
    return hits


def per_file(hits: list[Hit]) -> dict[str, int]:
    out: dict[str, int] = {}
    for rel, _, _ in hits:
        out[rel] = out.get(rel, 0) + 1
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--update", action="store_true", help="write current counts as the new baseline")
    ap.add_argument("--list", action="store_true", help="print every offending line")
    args = ap.parse_args()

    hits = scan()
    counts = {k: len(v) for k, v in hits.items()}

    if args.list:
        for key, (label, _) in COUNTERS.items():
            print(f"== {label} ==")
            for rel, ln, code in hits[key]:
                print(f"{rel}:{ln}: {code}")
            print(f"{counts[key]} {label} literals across {len(per_file(hits[key]))} files\n")
        return 0

    if args.update:
        BASELINE.write_text(json.dumps(counts, indent=2) + "\n")
        for key, (label, _) in COUNTERS.items():
            print(f"baseline set: {key} = {counts[key]}  ({label})")
        return 0

    baseline: dict[str, int] = {}
    if BASELINE.exists():
        baseline = json.loads(BASELINE.read_text())

    failed = False
    dropped = False
    for key, (label, _) in COUNTERS.items():
        count = counts[key]
        # A counter with no baseline yet is not enforced until --update runs.
        if key not in baseline:
            print(f"ℹ️  design-tokens guard: {count} {label} literals (no baseline yet — run --update).")
            continue
        base = baseline[key]
        if count > base:
            failed = True
            print(f"❌ design-tokens guard: {count} {label} literals in UI code (baseline {base}).")
            print("   New raw values were added. Use a semantic token from theme.ts instead.")
            print("   Worst offenders:")
            for rel, n in sorted(per_file(hits[key]).items(), key=lambda kv: -kv[1])[:8]:
                print(f"     {n:>3}  {rel}")
        elif count < base:
            dropped = True
            print(f"✅ design-tokens guard: {count} {label} (baseline {base}). "
                  f"Debt dropped by {base - count}.")
        else:
            print(f"✅ design-tokens guard: {count} {label} literals, at baseline ({base}).")

    if failed:
        print("   Add a token to theme.ts first. Run --list to see them.")
        return 1
    if dropped:
        print("   Run --update to lock the lower baseline in.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
