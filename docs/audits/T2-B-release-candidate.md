# T2-B — Release candidate and feature freeze

## Source and scope

The frozen build inputs are from `7f9ab1791b5e7a45dbcb3792fe22edbf39be6130`. This revision synchronizes `dev` with `main` at `58cf92cf8ac1924f35e99fdf5e06af2bb96794a4`. The four commits unique to `main` were earlier PR merges. The synchronization kept the exact production tree from `dev` at `0050f7583584f596e19311e9bee10d657f1036d5`. The release handoff commit updates documentation and smoke tests.

- The four Volumes are ELSEWHERE, DAYBREAK, DESCENT and ORBIT. All three targets carry Standard, Sightseeing and Showcase, English and Simplified Chinese, Auto Boost and portrait and landscape play.
- The frozen ruleset is `precision-v5`, with 50% Precision and a 30% Near Miss band for the main course and Encore. Center Reticle was removed from the player.
- Toy carries the native container adapter, four Volume leaderboards, authorized cloud sync for personal Bests and the 1440 × 1080 Holographic Flight Archive PNG. Each board accepts qualifying Standard Normal escapes on Main, Challenge or Bonus. A genuine live run, current rules, ordinary random seed and zero recovery-neutralized gates are required. [Eligibility and score ceilings](../toy-development.md#leaderboards-and-competitive-records)
- INTL and CN Web retain the Technical Explorer and production diagnostic entry points. CN alone includes the registration footer. Both Web regions retain the international canonical.

## Local acceptance

Verification used Node 24.22.1 and Chrome 158.0.8127.37 on Windows. TypeScript passed. The core suite passed 396 tests across 41 files.

| Target | Production output | Browser acceptance |
| --- | --- | --- |
| INTL Web | `VITE_REGION=intl npm run build`, 113 static files | 6 passed. The CN-only footer check was skipped. |
| CN Web | `VITE_REGION=cn npm run build`, 113 static files | 7 passed, including registration links, badge and compact touch layout. |
| Bilibili Toy | `npm run package:toy` after both Web builds | 19 passed across the nested release, native adapter, leaderboard and player service scenarios, including the native case's targeted rerun. Platform calls used offline fixtures or an intercepted SDK. |

The first INTL build hit the previously documented Windows prerender timeout on `/debug/interface/`. Both successful Web builds used `NODE_OPTIONS=--dns-result-order=ipv4first --import=./.local/t1-b/ipv4-preview.mjs` locally. The complete prerendered artifacts were served for testing. The CN no-script smoke test now expects the region's actual language, and the Toy native test measures the menu controls against a simulated host capsule. [Verification procedure](../verification.md#release-candidate-checks)

Web checks covered prerendering, locale persistence, the Explorer, fixed-time diagnostics, Flight Recorder, registration isolation, static routes, MIME types and caching. The Web artifact scans excluded Toy SDK and services. The Toy build audited 155 rendered modules for production boundaries. Its artifact and ZIP checks excluded Debug, Mock, Dev Console, fixtures and registration assets. The source and all three artifacts were checked for Center Reticle. All targets carry the BSD-3-Clause license, Chakra Petch and Rajdhani OFL files, and bundled dependency notices.

## Final Toy package

- Path `build/packages/sofaraway-toy.zip`
- Size 488,308 bytes across 15 files
- SHA-256 `8e8102a8c2b2c0c7433fdbe026f0a019ccb3aa7c23a78596d1b9abe230f12e0d`
- The pinned official Toy Doctor passed for slug `sofaraway` with zero findings. Every ZIP entry matched the SHA-256 of its browser-tested build file.

## Hosted verification after release authorization

- On current Android and iOS Bilibili clients, verify portrait and landscape transitions, immersive state, safe areas, background and foreground recovery, container close, and continuous input and audio. Exercise unsupported capabilities and the PC Web fallback. [Device checklist](T1-C-native-container-integration.md#bilibili-app-checklist)
- Verify guest standings, first-submit consent, high-water scores, account changes and all four boards. Check real all-time and weekly propagation, ties, rollover and shared request throttling using authorized genuine results. Confirm preview and live separation before any write.
- Verify a stable Toy-scoped `toyOpenId`, cloud read and write permissions, account isolation and reconciliation after concurrent device writes. Exercise first authorization, denial and session change across App and PC Web.
- Verify native image sharing and album permissions with the generated 1440 × 1080 PNG, share-sheet handoff and foreground return. Verify nickname fallback and the PC Web card preview.
- After manual Web deployment, smoke-test public routes, regional registration, cache and 404 behavior on each hosting origin. [Web deployment checks](../verification.md#hosting-the-production-build)

Hosted platform checks are pending. Completion of the promotional video and publisher authorization gate Bilibili Toy publication.
