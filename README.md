# Countdown Clock

Version **2.2.0**

Fullscreen New Year's countdown clock built with vanilla HTML, CSS, and WebGL1 shaders — no bundler or external UI libraries.

![Countdown Clock](assets/screenshot.png)

## Features

- **Live New Year's countdown (`DD:HH:MM:SS:MS`):** Counts down to local midnight on January 1, runs a celebration sequence at zero, and automatically rolls over to the next year.
- **WebGL1 shader pipeline (`docroot/js/shaders.js`):**
  - Procedural CSS-parity tiled linear-gradient pass (`GL Parity`) with automatic CSS fallback when WebGL is unavailable or `prefers-reduced-motion` is enabled.
  - Switchable post-processing modes: `CSS Gradients`, `GL Parity`, `Decay`, `Glitch`, `Spiral`, and `Crazy`.
  - Ping-pong partial block persistence across background cuts (alternating rows, alternating columns, checkerboard, per-block lifetime, horizontal scanbands, and macro-blocks) with progressive glitch degradation (`uChaos`) over time.
  - Ping-pong frame reverb pass for brightness-weighted ghosting trails.
- **Typography & cadence:** Solid white `VT323` digits with a crisp white stroke overlay, a per-second left-to-right inverted (`mix-blend-mode: difference`) sweep across digits and colons, and an eased left-to-right digit bounce every 10 seconds.
- **Drop-down control panel:** Top-anchored opaque overlay panel for mode selection, shader switching, persistence/reverb toggles, and decay reset.
- **Safety & accessibility:** Celebration flash and blink rates are throttled below 3 Hz (WCAG 2.3.1), and animations pause cleanly under `prefers-reduced-motion`.

## Quick Start

Serve `docroot/` from any static HTTP server:

```sh
python3 -m http.server 8765 --directory docroot --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/` in a browser.

## Controls & Shortcuts

| Key / Control | Action |
| :--- | :--- |
| `T` or `Esc` | Toggle the top control panel and mouse cursor |
| `S` | Cycle background shader mode |
| `R` | Preview the rat animation |
| `Shift+R` | Reset progressive decay and persisted blocks |
| `C` | Spawn a chip in view (WebGL effects modes) |
| **New Year** | Hide controls, enter fullscreen, and count down to Jan 1 |
| **10s Test** | Hide controls and run a 10-second test countdown |
| **Celebration** | Preview the post-midnight celebration sequence |
| **Persist** | Toggle partial block persistence across background cuts |
| **Reverb** | Toggle ping-pong frame ghosting trails |
| **Reset Decay** | Clear persisted blocks and restart the chaos ramp |

## Repository Layout

```text
.
├── VERSION                 # Canonical semantic version (single source of truth)
├── assets/
│   └── screenshot.png
├── docroot/
│   ├── index.html          # Markup and drop-down control panel
│   ├── css/main.css        # Layout, typography, stroke/blend layers, and panel UI
│   └── js/
│       ├── shaders.js      # Multi-pass WebGL1 gradient, effect, and reverb pipeline
│       └── main.js         # Countdown timer, sweep/bounce choreography, and controls
└── tools/
    ├── bump_version.py     # Updates VERSION and all registered copies in lockstep
    └── version_files.txt   # Version copy rules for bump_version.py
```

## Versioning

Follows semantic versioning (`MAJOR.MINOR.PATCH`) with `VERSION` at the repository root and annotated tags formatted as `v<version>-<effort>`:

```sh
python3 tools/bump_version.py --check
python3 tools/bump_version.py patch|minor|major
```

The pre-WebGL CSS baseline is tagged at `v1.0.0-css-countdown` (and the v1 web hotfix at `v1.0.1-web-hotfix`).
