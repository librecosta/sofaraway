# Bilibili Toy development

Use Node 24 and run `npm ci` from the repository root. The Toy entry shares the Web player's game code. Its distribution is `cn / bilibili / zh-CN` by default and it keeps its own settings and records. Both languages are available in Settings.

| Task | Command | Output or address |
| --- | --- | --- |
| Develop with HMR | `npm run dev:toy` | [Toy Dev Console](http://127.0.0.1:5174/) |
| Build Toy Release | `npm run build:toy` | `build/toy/` |
| Preview the release build | `npm run preview:toy` | [Nested player entry](http://127.0.0.1:4174/toy/sofaraway/index.html) |
| Build and package for upload | `npm run package:toy` | `build/packages/sofaraway-toy.zip` |
| Run focused browser checks | `npm run test:toy` | `test-results/toy/` |
| Check the competitive score contract | `npm run test:unit -- tests/core/toy-competition.test.ts tests/core/run-policy.test.ts` | Local unit checks |

Stop either interactive server with Ctrl+C in its terminal. The tests start and stop their own servers and build the release first. Install Chromium with `npx playwright install chromium`, or set `TOY_CHROMIUM_CHANNEL=chrome` to use installed Chrome. Set environment variables with `$env:TOY_CHROMIUM_CHANNEL = 'chrome'` in PowerShell.

The Dev Console runs offline. Use Android or iOS with a portrait viewport to check phone layouts. **Play Landscape** requests landscape and immersion together. Use Settings to select portrait or landscape, or exit immersion from the player. The console shows the requested and confirmed modes alongside the simulated viewport.

Set the safe-area insets, capsule width and height, and bottom bar height to exercise the menu, HUD, and modal layout. **Mode response** can accept, reject, or acknowledge without a state change. **Request delay** controls when a successful state change arrives. **SDK unavailable** restores browser behavior. **Suspend**, **Resume**, and **Close container** exercise the runtime lifecycle. **Reset simulation** clears the console state and reopens a closed mock session. The iframe retains its canvas during display changes. The host browser provides WebGL, audio and input. Dev player settings and records use a separate `.dev` namespace.

Preview serves exactly `build/toy/` with real static 404s. To simulate another mount, run `node tools/serve-static.mjs build/toy 4174 /your/nested/path/` and open `/your/nested/path/index.html`. Web builds may clean the shared `build/` directory, so run Toy packaging after the Web builds when preparing all three artifacts.

## Native container behavior

Toy Release loads the official SDK asynchronously on Bilibili HTTPS Toy paths and in the published `www.bilibilitoy.com` game iframe with a verified `www.bilibili.com` parent. Use the game iframe's DevTools context when inspecting `window.toy`. The SDK loader reuses an existing SDK and can retry a transient failure. Leaderboards and cloud save use their own capability checks on both desktop and App. Only App sessions probe native container controls. The standalone nested preview stays offline. A supported mode change is confirmed by a matching reported state. The player starts a flight with a separate gesture after preparing the display. [Production host investigation](audits/T5-H1-live-toy-compatibility-hotfix.md)

If a Bilibili App phone is still in portrait and the SDK confirms mode control during startup, the Toy requests landscape and immersion together once. It waits up to 800 ms for confirmation of a request already sent. Saved portrait takes precedence. Late capability detection or a failed request leaves the menu playable with manual display controls when available.

The SDK reports viewport dimensions and edge insets in CSS pixels. The canvas uses the container's available dimensions and the safe-area variables pad the UI. The inspected SDK's container type has no capsule rectangle. In the App layout, the top menu controls stay left and the touch Pause button moves away from the upper-right corner. The Mock uses its explicit capsule and bar dimensions to test occlusion. [Official SDK reference](https://www.bilibili.com/toy/publish/sdk) · [Public SDK client](https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js)

The Toy defaults to High quality on phones without a saved quality preference. A valid saved quality takes precedence. **Touch Sensitivity** is a separate local phone setting from 75% to 200%, with 160% as the default and 100% matching the original response. It takes effect on the next drag, including after a change in pause settings. The multiplier applies to relative touch movement at input capture before the usual steering limits.

## Leaderboards and competitive records

Open **Leaderboards** from the player menu to view all-time and weekly standings for the current Volume. Both periods request the public SDK maximum of 100 entries per board. The board slots are ELSEWHERE 1, DAYBREAK 2, DESCENT 3 and ORBIT 4. Slot 5 is reserved.

A live interactive Standard run at any difficulty can qualify on Main, Challenge or Bonus. Both escapes and terminated flights qualify, including flights that end before choosing a route. Qualification requires the current scoring rules, ordinary random seed policy and zero recovery-neutralized gates in the main course and Encore. Boost, pause and muted play follow the ordinary rules. Results submits the existing integer main score plus earned Encore points. Each difficulty and route keeps its scoring multiplier, and all eligible runs share the same Volume board.

On supported hosts the first eligible menu opening shows the **Cloud Save** dialog automatically. Players can close it and reopen it from **Cloud Save** later. The official SDK requests profile consent when the player chooses an authorization action. Declining consent pauses automatic reconnection until the player opens setup again. The two automatic options are separate and remembered for the verified Bilibili account on that device. The platform may request separate consent on the first valid score submission. When enabled, a genuine eligible flight started under the verified account attempts one automatic submission at settlement. The account is checked again before dispatch. Manual submission and retry remain available in Results where appropriate. A rejected permission disables that account's automatic option.

| Volume | Main | Challenge | Bonus |
| --- | ---: | ---: | ---: |
| ELSEWHERE | 613,268 | 686,580 | 627,930 |
| DAYBREAK | 490,870 | 551,433 | 490,552 |
| DESCENT | 624,900 | 663,150 | 603,384 |
| ORBIT | 453,685 | 491,935 | 430,097 |

The table shows the highest conservative ceiling across all supported difficulties for each Volume and route. The test weights only branch gates by their route multiplier and budgets maximum Boost travel, capped Combo, maximum crossing bonuses, Resonance, a Lumen pickup and Encore at the shortest allowed spacing. Each ceiling fits within the SDK's positive limit of 16,777,215. The submission boundary validates the settled total against the SDK range. [Competition contract](../toy/leaderboard-contract.ts) · [Ceiling test](../tests/core/toy-competition.test.ts)

In `npm run dev:toy`, use **Mock leaderboards** to switch accounts, hide the seeded rows, vary response delays and trigger network failures, timeouts or rate limits. Choose **Mock result route** and open **Show mock results** to preview an eligible development-only settlement. A successful mock submission updates that account's high-water score in both mock periods. Change account and refresh to verify personal ranks. **Reset mock ranks** clears the in-memory service and fixture. The console works without a Bilibili session or network connection to the platform. For local images, set `TOY_CAPTURE_RANKS=1` and run `npm run test:toy`. Images are saved under `.local/t1-d/`.

The inspected public SDK blocks writes under `/toy/preview`. Test simulated submissions locally. Verify App and PC availability, first-submit consent, account changes, weekly rollover and physical-device layout in the appropriate publisher-authorized environment. [T1-D implementation report](audits/T1-D-leaderboard-competitive-records.md) · [Official request guidance](https://github.com/bilibili/toy/blob/main/skills/toy/references/content-checklist.md#7-用了云存储--排行榜调用节奏上线后才爆的那类)

## Cloud save and result cards

Open **Cloud Save** from the menu for manual **Authorize and Sync** or enable **Sync cloud saves automatically** in online setup. The publisher must enable the profile capability that returns a stable `toyOpenId`. Automatic sync reads the verified account's Best scores when entering the menu and writes after a newly settled, improved account-owned Standard Best. Anonymous device history, device Best and Last and preferences outside this feature are outside cloud sync. An unsynced flight is still available in the ordinary device records if you close the page. Cloud and leaderboard reuse one request budget and stop stale work on session changes.

Select **Share Result** after a player flight to preview a 1440 × 1080 Holographic Flight Archive PNG. Each Volume has its own Canvas 2D optical motif. The nickname is requested through the SDK when the card opens, with the localized Bilibili player label available if the request fails. Native buttons appear for supported SDK abilities. Standalone preview and PC Web can display the local card.

Use the **Mock leaderboards** account, response and delay controls with **Mock cloud and sharing**. The seeded conflict provides different Bests per account. Switch to **Incompatible scoring version** to check that sync preserves both stores, or use the response control to exercise failures and cooldown. Choose **Mock result volume**, then select **Show mock results** and open the sharing preview. The share capability control simulates all native actions, Toy link sharing only, or the local card by itself. The fixture remains offline.

```sh
npm run test:unit -- tests/core/toy-player-services.test.ts
npm run test:toy -- tests/toy/player-services.spec.ts
```

Set `TOY_CAPTURE_ARCHIVE=1` to export both locales and all four Volume cards directly from the preview canvas into `.local/t1-e-f1/`. Set `TOY_CAPTURE_SERVICES=1` for the cloud panel capture under `.local/t1-e/`. Hosted cloud authorization, storage and native sharing are release-phase checks. See the [T1-E implementation report](audits/T1-E-cloud-save-result-sharing-flight-assist.md) and [official SDK](https://www.bilibili.com/toy/publish/sdk).

## Official preflight

T0 cached the verified CLI, Agent Skill and Doctor under the ignored `.local/t0-toy/`. The checked Windows CLI is `v0.6.6` (`c760fd2`). On a clean machine, use the [official CLI installation guide](https://github.com/bilibili/toy/blob/f418536cc463ad598a775bc1ad6cfb0505905ab7/skills/toy/references/installation.md) and the [official Agent Skill](https://github.com/bilibili/toy/blob/f418536cc463ad598a775bc1ad6cfb0505905ab7/skills/toy/SKILL.md). Keep local tools in an ignored directory or on your user PATH.

```sh
toy version
toy --help-json --json
npm run package:toy
python .local/t0-toy/toy_doctor.py build/packages/sofaraway-toy.zip --slug sofaraway --json
```

On Windows, use `.local/t0-toy/toy.exe` in place of `toy` if using the cached binary. If the Doctor is missing, save the [pinned official script](https://raw.githubusercontent.com/bilibili/toy/f418536cc463ad598a775bc1ad6cfb0505905ab7/skills/toy/scripts/toy_doctor.py) as `.local/t0-toy/toy_doctor.py`. Use `python3` where Python is installed under that command. These checks can run without a Bilibili account.

## Hosted preview

The release-candidate report records the original local validation. The Toy is now live. Apply compatibility updates to the existing Toy with publisher authorization. [Release candidate](audits/T2-B-release-candidate.md) · [Live Toy](https://www.bilibili.com/toy/sofaraway/index.html)

When the publisher authorizes an upload, use `toy login` with the creator account that has Toy permissions. Run `toy create --help-json --json` or `toy update --help-json --json` first, since the accepted arguments depend on the installed CLI. In the verified CLI, `toy create build/packages/sofaraway-toy.zip --slug sofaraway --visibility link-only --json` creates a preview upload for a new Toy, and `toy update <id> build/packages/sofaraway-toy.zip --json` previews a package for an existing Toy. Both commands upload the ZIP. Keep `--yes` out of preview commands, since it submits for review. Supply publisher-approved metadata and any required poster or icon according to the current CLI help.

Open the returned `preview_url` in a browser and, where supported, on physical Android and iOS Bilibili clients. Follow the [T1-C device checklist](audits/T1-C-native-container-integration.md#bilibili-app-checklist). Verify creator-preview permissions and the separation of preview and live records before any authorized service check. Use test accounts and isolated data for service checks. [T0 platform compatibility audit](audits/T0-toy-platform-compatibility.md)

If startup stalls, capture the visible screen and record the phone model, OS, Bilibili App version and entry path. The branded loader is available before the game module runs. It offers a reload after a startup failure. In the game frame's developer tools, inspect `data-toy-boot-stage`, `data-toy-boot-error`, `data-toy-boot-detail` and `data-toy-sdk` on the document element. A ready game has reached `BOOT-06`. An SDK failure can occur independently. [Device checks](audits/T5-H1-live-toy-compatibility-hotfix.md#physical-device-and-signed-in-checks)
