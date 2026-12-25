#!/usr/bin/env python3
"""Set the version everywhere it is written (CONVENTIONS.md rules 12-15).

	python3 tools/bump_version.py patch|minor|major     # bump from VERSION
	python3 tools/bump_version.py 1.2.3                  # set explicitly
	python3 tools/bump_version.py --check                # verify every copy agrees (exit 1 if not)
	python3 tools/bump_version.py --list                 # show every copy found
	python3 tools/bump_version.py --unit units/drive patch   # one unit of a multi-unit repo

In a repository holding several units, each with its own VERSION (ratfactory-effects'
units/<unit>/, pedals' pedals/<P00n>/), pass --unit <dir>: VERSION, config.h and plists are
then looked for under that directory, and its extra copies are listed in
<dir>/version_files.txt. Without --unit and without a root VERSION, --check and --list
cover every unit found.

The family copy lives in ratfactory-master-roadmap/tools/; each repository copies it
verbatim. VERSION at the repository root is the source. The copies are found, not
configured:

  - every config.h outside vendored trees that defines PLUG_VERSION_STR, with its
    PLUG_VERSION_HEX and the *-Info.plist files in its resources/ directory
    (CFBundleShortVersionString, CFBundleVersion, the "<Name> v<x.y.z> ..." info string,
    the AU <integer> version and "AudioUnit Version" hex string);
  - a literal `project(<name> VERSION x.y.z` in the root CMakeLists.txt (a project that
    reads VERSION instead has nothing to rewrite);
  - extra copies listed in tools/version_files.txt, one per line:
        <path> <TAB> <regex with exactly one group around the version>

Hex values are (major << 16) | (minor << 8) | patch. Standard library only.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASE = ROOT
VERSION = ROOT / "VERSION"
EXTRA = ROOT / "tools" / "version_files.txt"


def set_unit(unit: str | None) -> None:
	global BASE, VERSION, EXTRA
	BASE = ROOT / unit if unit else ROOT
	VERSION = BASE / "VERSION"
	EXTRA = (BASE / "version_files.txt") if unit else (ROOT / "tools" / "version_files.txt")


def units() -> list[str]:
	"""Directories below the root holding their own VERSION (multi-unit repositories)."""
	out = []
	for p in sorted(ROOT.rglob("VERSION")):
		r = str(p.parent.relative_to(ROOT))
		if p.parent != ROOT and not SKIP.search(r + "/") and r.count("/") < 3:
			out.append(r)
	return out
SKIP = re.compile(r"(^|/)(third_party|iPlug2|vendor|external|deps|node_modules|build|out|\.git)/")
VER = r"(\d+\.\d+\.\d+)"


def parse(v: str) -> tuple[int, int, int]:
	m = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", v.strip())
	if not m:
		raise SystemExit(f"not a version: {v!r}")
	return int(m.group(1)), int(m.group(2)), int(m.group(3))


def as_hex(v: tuple[int, int, int]) -> int:
	return (v[0] << 16) | (v[1] << 8) | v[2]


def from_hex(n: int) -> str:
	return f"{n >> 16}.{(n >> 8) & 0xff}.{n & 0xff}"


def rel(p: Path) -> str:
	return str(p.relative_to(ROOT))


def configs() -> list[Path]:
	out = []
	for p in sorted(BASE.rglob("config.h")):
		if SKIP.search(rel(p)):
			continue
		if re.search(r'^#define\s+PLUG_VERSION_STR\s+"', p.read_text(errors="ignore"), re.M):
			out.append(p)
	return out


# Each rule: (path, pattern, kind). kind "str" = group is x.y.z; "hex" = group is a hex
# number; "int" = group is a decimal (major<<16|minor<<8|patch).
def rules() -> list[tuple[Path, str, str]]:
	r: list[tuple[Path, str, str]] = []
	for cfg in configs():
		r.append((cfg, r'#define\s+PLUG_VERSION_STR\s+"' + VER + '"', "str"))
		r.append((cfg, r"#define\s+PLUG_VERSION_HEX\s+0x([0-9A-Fa-f]+)", "hex"))
		for pl in sorted((cfg.parent / "resources").glob("*-Info.plist")):
			r.append((pl, r"<key>CFBundleShortVersionString</key>\s*<string>" + VER + "</string>", "str"))
			r.append((pl, r"<key>CFBundleVersion</key>\s*<string>" + VER + "</string>", "str"))
			r.append((pl, r"<string>\w[\w ]* v" + VER + r" [^<]*</string>", "str"))
			r.append((pl, r"<key>version</key>\s*<integer>(\d+)</integer>", "int"))
			r.append((pl, r"<key>AudioUnit Version</key>\s*<string>0x([0-9A-Fa-f]+)</string>", "hex"))
	cm = BASE / "CMakeLists.txt"
	if cm.exists():
		r.append((cm, r"project\(\s*[\w-]+\s+VERSION\s+" + VER, "str"))
	if EXTRA.exists():
		for line in EXTRA.read_text().splitlines():
			if line.strip() and not line.lstrip().startswith("#"):
				path, pat = line.split("\t", 1)
				r.append((BASE / path.strip(), pat.strip(), "str"))
	return r


def found() -> list[tuple[str, str]]:
	out = [("VERSION", VERSION.read_text().strip().lstrip("v"))]
	for path, pat, kind in rules():
		if not path.exists():
			out.append((f"{rel(path)} (missing)", "?"))
			continue
		for m in re.finditer(pat, path.read_text(errors="ignore")):
			g = m.group(1)
			if kind == "hex":
				n = int(g, 16)
				if kind == "hex" and n == 0:
					continue  # an unset template value, not a copy
				g = from_hex(n)
			elif kind == "int":
				g = from_hex(int(g))
			out.append((f"{rel(path)}: {pat.split(chr(92))[0][:40]}", g))
	return out


def write(v: tuple[int, int, int]) -> None:
	s = f"{v[0]}.{v[1]}.{v[2]}"
	raw = VERSION.read_text().strip()
	VERSION.write_text(("v" if raw.startswith("v") else "") + s + "\n")
	by_file: dict[Path, list[tuple[str, str]]] = {}
	for path, pat, kind in rules():
		by_file.setdefault(path, []).append((pat, kind))
	for path, pats in by_file.items():
		if not path.exists():
			continue
		t = path.read_text()
		for pat, kind in pats:
			def sub(m: re.Match, kind=kind) -> str:
				g = m.group(1)
				if kind == "str":
					new = s
				elif kind == "hex":
					if int(g, 16) == 0:
						return m.group(0)
					new = f"{as_hex(v):0{len(g)}X}" if g.isupper() or g.isdigit() else f"{as_hex(v):0{len(g)}x}"
				else:
					new = str(as_hex(v))
				a, b = m.span(1)
				return m.group(0)[: a - m.start()] + new + m.group(0)[b - m.start():]
			t = re.sub(pat, sub, t)
		path.write_text(t)


def main(argv: list[str]) -> int:
	if argv[:1] == ["--unit"]:
		set_unit(argv[1])
		return run(argv[2:], argv[1])
	if not VERSION.exists() and argv[:1] in (["--check"], ["--list"]):
		found_units = units()
		if not found_units:
			raise SystemExit("no VERSION at the root and no units below it")
		rc = 0
		for u in found_units:
			print(f"[{u}]")
			set_unit(u)
			rc |= run(argv, u)
		return rc
	return run(argv, None)


def run(argv: list[str], unit: str | None) -> int:
	if not argv or argv[0] in ("-h", "--help"):
		print(__doc__)
		return 0
	if argv[0] in ("--check", "--list"):
		items = found()
		want = items[0][1]
		bad = 0
		for name, got in items:
			ok = got == want
			bad += not ok
			if argv[0] == "--list" or not ok:
				print(f"  {'ok  ' if ok else 'DIFF'} {name}: {got}")
		print(f"{want}: {len(items)} copies, {'all agree' if not bad else f'{bad} disagree'}")
		return 1 if bad else 0
	cur = parse(VERSION.read_text())
	if argv[0] == "patch":
		new = (cur[0], cur[1], cur[2] + 1)
	elif argv[0] == "minor":
		new = (cur[0], cur[1] + 1, 0)
	elif argv[0] == "major":
		new = (cur[0] + 1, 0, 0)
	else:
		new = parse(argv[0])
	write(new)
	print(f"{'.'.join(map(str, cur))} -> {'.'.join(map(str, new))}")
	return run(["--check"], unit)


if __name__ == "__main__":
	sys.exit(main(sys.argv[1:]))
