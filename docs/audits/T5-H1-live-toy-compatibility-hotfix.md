# T5-H1 Live Toy host and SDK compatibility hotfix

Investigated the published SoFarAway entry on 2026-11-30. The release commit is based on `303dc33` and produces the archive listed below.

## Published host findings

- The public entry on `www.bilibili.com` wraps a separate game document at `https://www.bilibilitoy.com/toy/sofaraway/index.html`. The iframe preserves its origin and permits scripts, forms, popups, downloads, pointer lock and user-activated top navigation. Its referrer policy is `no-referrer`. The old game iframe had neither an SDK request nor a `window.toy` global. The old `bilibili.com` suffix check excluded the actual game origin, so the adapter skipped the SDK. [Published entry](https://www.bilibili.com/toy/sofaraway/index.html)
- The wrapper and game document returned HTTP 200. The hashed entry, player and runtime modules, CSS and fonts also returned 200 with the expected content types. The game HTML used `private, no-cache`; hashed assets used a one-year immutable cache. No CSP response header, CSP meta tag or relevant resource failure appeared in the observed Chrome sessions. Desktop Chrome and mobile emulation reached the menu and rendered its canvas, including a run using an Android WebView-style Bilibili App user agent. These browsers had no native bridge. The physical App white screen remains unexplained.
- Loading the official CDN script in the published game iframe exposed `window.toy`. Desktop `isSupport` returned true for leaderboard, profile and cloud methods and false for the probed native container methods. A real anonymous public rank read returned an empty list. Personal rank and direct cloud reads returned `not_logged_in` (`-101`). The profile call used during cloud sync returned HTTP 200 and an `unauthorized` service status. The SDK surfaced it as a code-less `http_error`. The game now recognizes that specific SDK error and asks the player to sign in. No live writes were attempted. [Public SDK source](https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js)

## SDK and startup changes

The creator SDK portal redirected the unauthenticated browser to `/toy/intro`. The public CDN script and official repository supplied the inspected behavior. The script sets `window.toy` at execution, then service calls can require the parent RPC bridge or an App bridge. `isSupport(method)` resolves to a boolean. An affirmative result indicates method support. Account login, user consent and publisher permissions are checked separately by the service. The public SDK inhibits writes on creator-preview paths. [Creator SDK portal](https://www.bilibili.com/toy/publish/sdk) · [Official FAQ](https://www.bilibili.com/opus/1241171666570051585) · [Official checklist](https://github.com/bilibili/toy/blob/cc67cef282a0da3afe8999c271909914d6737730/skills/toy/references/content-checklist.md) · [Public SDK source](https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js)

The adapter keeps the existing HTTPS Bilibili Toy paths and accepts the observed game host with a verified official immediate parent. It checks the browser's ancestor origin or referrer when available. With neither available, it validates the official RPC hello against both the immediate parent window and its exact origin. The published wrapper answered this handshake in a read-only probe. Browsers that hide the parent's origin depend on Bilibili keeping this handshake available. The game asynchronously reuses or loads the official SDK script. Concurrent callers share an attempt and can retry after a temporary script or capability failure. Each script wait is capped at five seconds. Native container probes remain App-specific. Service messages distinguish a load failure, unsupported capability, login, authorization, request limits, network or timeout, and explicit server rejection. The existing request budgets, score qualification, board mapping and per-account cloud ownership stay in effect.

The initial HTML renders a lightweight loading and reload panel. Its classic script watches the next startup step, reports same-origin asset failures and startup exceptions, and clears the panel when the menu is ready. The SDK state is observable separately. The production bundle retains Vite 8.3.8's default modern-browser target and requires WebGL2. The inspected desktop and emulated sessions provided no evidence of a specific syntax, browser API or renderer failure on the physical device.

| Code | Startup checkpoint |
| --- | --- |
| BOOT-01 | HTML rendered. |
| BOOT-02 | The module entry executed. |
| BOOT-03 | The player and runtime modules loaded. |
| BOOT-04 | React committed the player. |
| BOOT-05 | The WebGL2 renderer initialized. |
| BOOT-06 | The menu became ready. |

The stage attribute tracks the latest completed checkpoint. On failure, the error attribute identifies the incomplete step.

## Verification and archive

- TypeScript and 15 focused competition and player-service unit tests passed.
- The 26 focused Toy browser checks passed. They cover the release bundle, missing resources, retry, missing WebGL2, successful boot, delayed SDK recovery, untrusted embedding, desktop services, and App capability fallback. The focused SDK and cloud tests were rerun after adding the anonymous profile error mapping.
- A browser replay kept the live outer page, host scripts, SDK and read-only service requests and substituted the new local player assets only. Desktop Chrome and Chrome with an App-style user agent reached BOOT-06 and loaded the real SDK. The desktop board rendered the live empty result and displayed the sign-in state. The cloud panel displayed its sign-in state after the real profile request. The replay used no native App bridge.
- The production build checked 155 rendered modules for Web, development and debug imports. Official Toy Doctor returned `ok: true` with no findings. [Doctor source](https://github.com/bilibili/toy/blob/cc67cef282a0da3afe8999c271909914d6737730/skills/toy/scripts/toy_doctor.py)
- The initial ZIP at `1abd3f7` contained 16 files and was 492,374 bytes. SHA-256 was `3a8810f7d68584f19b828f69852f5e7c2eea333719ac1bdf098caa4720e907a1`.

## Player-facing loader follow-up

The Toy now presents a SoFarAway wordmark, an animated octagonal gate and a segmented indicator driven by startup progress. The loader renders before the module, respects reduced motion and presents a localized retry only when startup fails. Stage, failure details and SDK readiness are available through developer tools. The optical mark and staged progress take inspiration from LibreCosta's web loader. [LibreCosta loading component](https://github.com/librecosta/website/blob/1ed8ff06f207bf60ed32e72263e2c48b8a62077a/src/components/expanse/ExpanseLoading.tsx)

The replacement ZIP at `a2c137a` contained 16 files and was 493,479 bytes. SHA-256 was `db85eb89ccac3f941a1316dbf05b6f0dfcf9aa561118c823858a885aad0eb167`. Toy Doctor returned `ok: true` with no findings. The focused startup suite passed. Desktop, portrait, landscape and failure screens were inspected in Chrome.

## Android startup handoff follow-up

Two consecutive screenshots on the affected Android device showed the deployed branded loader advancing around the React checkpoint and then a white game area under the intact native shell. They establish that HTML and game JavaScript ran. They do not establish that the renderer finished its first frame or that the App's WebView process exited. The deployed artifact still reached the menu and loaded the official SDK in desktop Chrome with an Android App-style user agent. That test had no native bridge. [Live Toy](https://www.bilibili.com/toy/sofaraway/index.html)

The publisher reproduced the live failure from both a dynamic post and the Toy listing over USB on an HONOR 50 (NTH-AN00), Android 14, Bilibili 9.16.1 and Huawei WebView 14.0.0.370. Android reported Adreno 642L graphics. The dynamic-entry screenshot confirmed a white WebView region. During the same reproduction the WebView accessibility tree exposed game controls and the ELSEWHERE menu. Android recorded page load completion and listed the renderer process afterward. The captured logs and process exit history contained no matching renderer-process exit, and the App exposed no WebView DevTools target. This localizes the reproduced symptom to presentation after menu setup. The device evidence does not identify the underlying compositor or host behavior.

The Toy now waits for the runtime's first scheduled menu draw with a live WebGL context and a subsequent animation frame with a nonempty menu before dismissing the loader. An uncaught React root failure can restore the static recovery screen after handoff. The background remains dark throughout the Toy document's lifetime, and the recovery screen keeps technical details in developer tools. The renderer and the native SDK adapter are unchanged.

The updated ZIP contains 16 files and is 493,896 bytes. SHA-256 is `67c1c1ce645c2a3fc91ef9a67be13b010fb876b656539693256d8d4b2482af5d`. Doctor returned `ok: true` with no findings. TypeScript and 16 focused browser checks passed, including separately delayed frame and menu layout, React root failure recovery, and the native and SDK startup paths. The new player also reached the menu with the real hosted wrapper and SDK in a browser replay.

## Huawei WebView zero-height viewport

After the publisher updated the live Toy, the same HONOR 50 showed the dark game background with the Bilibili shell still visible. A standalone, offline APK on that phone reproduced the blank game area using the published game assets. Huawei WebView 14.0.0.370 reported Chromium `99.0.4844.88` and lacked CSS `:has()` and `dvh` support. In the 360 × 569 CSS pixel test viewport, the game reached BOOT-06 while `main`, the WebGL canvas and the UI layer measured 360 × 0. The menu itself returned a positive height, so the previous readiness check could dismiss the loader while the clipped game layers were still invisible.

The published CSS retained only `height: 100dvh` and left the fixed viewport's bottom edge unconstrained. CSS optimization had removed the preceding percentage height. Setting the fixed viewport's four edges to zero and using `height: auto` as the only change gave the viewport, canvas and menu the full 360 × 569 area. The complete menu and WebGL scene appeared on the same phone. Giving the document body a full height by itself left the viewport collapsed.

The compact layout now fills all four edges by default and uses `100dvh` only when the browser supports it. The Toy SDK's reported height still caps the viewport, with `100vh` as the compatible bound. The branded loader waits for a nonzero canvas as well as a laid-out menu. The rebuilt release assets started cold in the phone's offline WebView with the full-size menu and canvas, and a separate cross-origin iframe test displayed the menu and entered an interactive flight. The device provider and WebGL settings were unchanged. The creator dashboard did not offer an App preview entry, so the corrected archive still requires a smoke test through the actual Bilibili App after the publisher updates the Toy.

The corrected ZIP contains 16 files and is 493,961 bytes. SHA-256 is `4dfa271b0cbdff7d7619cb25c6cb9ecda9d948002d7684310845808c563d50af`. Official Toy Doctor returned `ok: true` with no findings. The 12 playable files in the ZIP byte-match those loaded on the phone. TypeScript and 19 focused Toy startup, native adapter and release browser checks passed. Both Web regions built with the existing local IPv4 prerender retry procedure after the initial INTL attempt hit the known Windows timeout.

## Native landscape menu follow-up

The publisher confirmed that the viewport fix restored play on the HONOR 50 in the live Bilibili App. A new screenshot showed the immersive landscape menu clipped below the volume selector. The compact menu had been governed by document viewport media queries even though the SDK separately sizes the game. In a 780 × 360 SDK viewport with the reported layout reproduced, the old menu scrolled to 665 CSS pixels when the document viewport was 780 × 760. Even with a matching 780 × 360 document viewport, the lower controls fell below the visible area with the simulated safe insets.

The menu now uses confirmed native phone landscape state, with the same compact layout for short native tablet containers. The brand and volume selection sit beside the mode and difficulty controls. The footer fits within the SDK insets with its original 44 CSS pixel touch targets. An unusually short container can still scroll. The rendering surface continues to fill the game area independently of the menu insets. The new archive requires a landscape smoke test in the live App.

TypeScript, both regional Web builds and all 21 focused Toy browser checks passed. The two landscape cases confirm that the menu fits before any scroll or touch, with matching and mismatched browser and SDK heights. They also exercise mode and difficulty selection and start a flight. The ZIP contains 16 files and is 494,264 bytes. SHA-256 is `149959e40d9f56f03536f766952eb269e70e42bb6256f19631aaddcdd16d4048`. Official Toy Doctor returned `ok: true` with no findings.

## Physical device and signed-in checks

1. After the publisher makes this package available on the existing entry, retry the same Bilibili App entry on the affected phone. Record the device model, OS, App version, network, entry path and time. Capture the screen if startup stalls, including whether the branded loading screen appeared. Also verify the new package works in the browser on the same phone.
2. If remote inspection is available, choose the actual `bilibilitoy.com` game frame. On Android use USB debugging and Chrome's device inspector, and use `adb shell dumpsys webviewupdate` to identify the WebView provider. If the App exposes no inspector target, capture the Android crash and Chromium entries from `adb logcat` while reopening the Toy. A WebView renderer-process exit needs App-side handling. On iOS use Safari Web Inspector if the App exposes the WebView. Preserve navigation and console logs. Capture the first failed request or uncaught exception, its status and content type, and the following values. Omit cookies, credentials and authorization headers. [Chrome WebView inspection](https://developer.chrome.com/docs/devtools/remote-debugging/webviews) · [Android renderer exit](https://developer.android.com/reference/android/webkit/WebViewClient#onRenderProcessGone(android.webkit.WebView,%20android.webkit.RenderProcessGoneDetail))

   ```js
   ({
     origin: location.origin,
     path: location.pathname,
     ua: navigator.userAgent,
     stage: document.documentElement.getAttribute('data-toy-boot-stage'),
     error: document.documentElement.getAttribute('data-toy-boot-error'),
     detail: document.documentElement.getAttribute('data-toy-boot-detail'),
     sdkState: document.documentElement.getAttribute('data-toy-sdk'),
     sdkGlobal: typeof window.toy
   })
   ```

3. In the authorized signed-in PC environment, open a public board, check personal rank, and verify first-submit consent using one eligible authentic flight. For cloud save, verify that the creator permission yields an account-bound `toyOpenId`, consent explicitly, and check sync in a second signed-in session. Keep simulated data local. The anonymous probes could verify reachability and service errors only. Signed-in writes and actual App startup still require publisher verification.
