# SoFarAway

> **A hypnotic browser rhythm runner. Thread the gates, ride the beat.**

Vol. I–IV · runtime procedural graphics and music · WebGL2 and Web Audio

[Play SoFarAway](https://sofaraway.librecosta.com/) · [Technical Explorer](https://sofaraway.librecosta.com/debug/)

![Purple gates and asteroids in ORBIT's blue and magenta AURORA nebula](public/social/orbit-aurora.jpg)

---

## What it is

You fly through a procedural world while the game synthesizes its soundtrack.
Aim for an opening in each gate. ORBIT also uses gates with two or three legal
openings. Hold Shift to reach the next gate sooner, or choose Sightseeing for
one-third forward speed and the same soundtrack.

Four rhythm-runner courses share the same runtime, steering and rendering pipeline.

| Course | World | Gate families | Soundtrack | Music body | Authored Normal gates | Normal route totals (Main / Challenge / Bonus) |
|---|---|---|---|---:|---:|---:|
| **I · ELSEWHERE** | Octagonal conduit | Iris, Square, Diamond | ELSEWHERE · 128 BPM | 3:30 | 144 | 141 / 145 / 157 |
| **II · DAYBREAK** | Skyglass cabin above a cloud sea | Crystal, Vertical, Horizontal | GLASSHOUSE · 120 BPM | 2:24 | 120 | 120 / 121 / 131 |
| **III · DESCENT** | Industrial facility and vertical well | Matrix 3×3, Slice Gate, Diagonal Weave | CONTROL · 136 BPM | 2:49.4 | 161 | 161 / 161 / 158 |
| **IV · ORBIT** | Asteroid fields and deep space | Single Aperture, Dual Aperture, Triple Aperture | STARWAKE · 128 BPM | 3:00 | 92 | 92 / 93 / 89 |

The authored count is measured before junction replacement. Each route total
includes the gates for that choice after replacement. Encore has its own plan
and count. The music body excludes any release tail.

The soundtrack sets the palette, the light pulses and the spacing of gates.
Your flight speed determines when you cross each gate.

## Play

Play in a browser with WebGL2 and JavaScript enabled. Start a run to hear its
soundtrack. Standard offers Easy, Normal, Hard and Impossible. The menu keeps
Best and Last by volume and difficulty in this browser, including Encore
bonuses in both totals. Runs with gates neutralized during recovery can update
Last. Sightseeing keeps a Last Visit for each volume.

The current scoring version is `precision-v5`. Precision uses a central zone
scaled to 50% of the effective opening. Near Miss rewards legal passages within
the 30% band along obstacle edges. Both awards also apply in Encore.

Showcase flies the selected route through the real Impossible course at cruise
speed. The pilot steers through the openings while the soundtrack and scene
play, with the flight HUD, scoring and record writes disabled.

## Run from source

Use Node 24 LTS.

```sh
npm ci
npm run dev
```

| Distribution | Default language | Production build | Output |
| --- | --- | --- | --- |
| INTL Web · Cloudflare Workers Static Assets | English | `VITE_REGION=intl npm run build` | `build/client/` |
| CN Web · EdgeOne Pages | Simplified Chinese | `VITE_REGION=cn npm run build` | `build/client/` |
| Bilibili Toy | Simplified Chinese | `npm run build:toy` | `build/toy/` |

On PowerShell, set `$env:VITE_REGION = 'intl'` or `$env:VITE_REGION = 'cn'`
before running the Web build. Use `npm start` for either Web artifact at
<http://127.0.0.1:8080>. The CN Web menu includes the China registration footer.
See the [verification and hosting guide](docs/verification.md).

Use `npm run dev:toy` for the offline Toy Dev Console and
`npm run preview:toy` for the production build at the nested static mount.
Run `npm run package:toy` after the Web builds to produce
`build/packages/sofaraway-toy.zip`. See the [Toy development guide](docs/toy-development.md).

### Bilibili Toy

The Toy player uses supported Bilibili App controls for orientation and
immersion. Each Volume has an all-time and weekly leaderboard. Genuine
Standard flights can submit scores on any difficulty and route using the
current scoring rules and zero gates neutralized by recovery. On supported
hosts, players can enable automatic submission and cloud sync for their personal
Bests, and share a 1440 × 1080 Holographic Flight Archive card from Results.
See the [eligibility and host checks](docs/toy-development.md).

### Tests

```sh
npx playwright install chromium
npm run typecheck && npm test
```

The [verification guide](docs/verification.md) lists focused browser, audio,
release and performance checks.

## Controls

| Input | Action |
| --- | --- |
| Mouse movement / touch drag | Steer across the viewport |
| Arrow keys / WASD | Steer |
| Hold left button / `Shift` | Boost on desktop |
| `X` | Start · retry |
| Click or tap START | Start |
| `M` | Mute |
| `P` / touch Pause button | Pause or resume |
| `Esc` | Back to menu |

**Auto Boost** in Settings maintains Boost throughout Standard flights on
desktop and touch devices. It is off by default and takes effect at the next
Start or Retry. Standard scores remain eligible for local records.

Settings also lets you switch between English and Simplified Chinese. The
international site starts in English and the China site starts in Simplified
Chinese, as does the Toy player. Your preference is saved for the current
distribution.

**Immersive Mouse** is off by default. Enable it in Settings on a supported
mouse-capable device to capture the mouse when you start, retry or resume a
flight. Press `Esc` to release the mouse and pause. Settings also offers Enter
and Exit Fullscreen. Immersive Mouse works independently of that control and
with browser fullscreen (`F11`). Browser-native fullscreen prompts can still
appear outside active pointer lock, and their behavior varies across browsers.

On compact touch devices, Settings defaults to a Landscape preference and
also offers Portrait. The game follows the current viewport. When the browser
supports locking orientation, the Fullscreen action applies the preference.
Rotating during flight pauses the run so you can resume from the same position.

## How it is built

React and TypeScript implement the interface, and React Router prerenders the
static site. Three.js and WebGL2 render geometry, materials and textures generated
by the game. Web Audio synthesizes the soundtracks in the browser.
Start at [AGENTS.md](AGENTS.md) for the contribution map and at
[engineering architecture](docs/engineering.md) for the current contracts.

## Technical Article

A development retrospective on procedural worlds, real-time music synthesis,
the relationship between musical time and flight space, and performance trade-offs.

[English](https://gopheratlas.com/notes/graphics-interaction/sofaraway-music-in-space-en/) · [简体中文](https://gopheratlas.com/notes/graphics-interaction/sofaraway-music-in-space/)

## Web Technical Explorer

Open `/debug/` directly or follow **Technical Explorer** from **Credits**.
Choose a volume and open a live experiment from its lab. Existing
`/debug/#section` and `/debug/legacy/#section` links redirect to the owning lab.

| Lab | What to inspect |
|---|---|
| `/debug/worlds/` | Fly the four production worlds. ORBIT offers density, seed, station and quality controls, plus AURORA and APHELION inspection. |
| `/debug/gates/` | Rotate production gate families and sample their legal openings. |
| `/debug/lighting/` | Scrub the production lighting scores independently of world station. |
| `/debug/materials/` | Compare lit ELSEWHERE surfaces, raw texture channels and effect specimens. |
| `/debug/gameplay/` | Compare authored charts, route totals, pickups and Encore plans. |
| `/debug/endings/` | Inspect ending presets, spatial motion, music time and results. |
| `/debug/audio/` | Play the four soundtracks with stem waveforms, cues, solo, mute, gain and WAV export. |
| `/debug/interface/` | Inspect production UI states in an isolated frame without changing settings or records. |

For reproducible captures and instrumentation, see the
[Web diagnostics reference](docs/verification.md#web-diagnostics).

## Project status

`dev` is the development branch and `main` is the Web production branch.
[Release candidate](docs/audits/T2-B-release-candidate.md) records the feature
freeze and the remaining Bilibili host checks. The Toy publication gate is
completion of the promotional video.
[Milestone history](docs/history.md) indexes the technical decisions,
validation evidence and proposals. [Archived screenshots](shots/) show
earlier revisions.

## Credits

Made by **[LibreCosta](https://github.com/librecosta)**.

**Inspiration.** The mechanic is inspired by **HelloRun** (HelloEnjoy, 2013), a
browser game that proved WebGL could be this hypnotic. No code, assets or audio from
it are used here. SoFarAway is an independent work that borrows a design idea and
takes it somewhere else.

## License and security

SoFarAway is licensed under the [BSD 3-Clause License](LICENSE).
The static build includes the project license, the fonts' SIL Open Font
License notices, and the bundled dependencies' third-party notices.

For security reporting, see the [private disclosure contact](SECURITY.md).
