import { browserSurface, safeAreaEdges } from './platform';
import type { ContainerMode, ToyContainerState, ToyPlatform, ToyPlatformState } from './platform';
import { RankError } from './leaderboard-contract';
import { BilibiliServices } from './sdk-services.client';
import type { BilibiliServiceMethods } from './sdk-services.client';

const scriptUrl = 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js';
const wrapperOrigin = 'https://www.bilibili.com';
const frameOrigin = 'https://www.bilibilitoy.com';
type Ability = 'getContainerState' | 'onContainerChange' | 'setContainerMode' | 'onPageClose';

interface BilibiliToySDK extends BilibiliServiceMethods {
  isSupport(ability: Ability | keyof BilibiliServiceMethods): Promise<boolean>;
  getContainerState(): Promise<unknown>;
  onContainerChange(listener: (state: unknown) => void): () => void;
  setContainerMode(mode: ContainerMode): Promise<void>;
  onPageClose(listener: () => void): () => void;
}

function sdkGlobal() {
  const sdk = (window as Window & { toy?: Partial<BilibiliToySDK> }).toy;
  return typeof sdk?.isSupport === 'function' ? sdk : undefined;
}

function hostedToy() {
  const { hostname, origin, pathname, protocol, port, ancestorOrigins } = window.location;
  if (protocol !== 'https:' || port || !pathname.startsWith('/toy/')) return false;
  if (/(^|\.)bilibili\.com$/i.test(hostname)) return true;
  if (origin !== frameOrigin || window.parent === window) return false;
  const parent = ancestorOrigins?.[0];
  if (parent && parent !== 'null') return parent === wrapperOrigin;
  return document.referrer ? new URL(document.referrer).origin === wrapperOrigin : 'handshake';
}

function verifyWrapper(signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  // Browsers can hide the no-referrer iframe's embedding origin. Confirm the official
  // SDK handshake with the immediate parent before loading a script in those browsers.
  return new Promise(resolve => {
    const ready = { ns: 'toy-sdk-rpc', type: 'ready' };
    const ping = () => window.parent.postMessage(ready, wrapperOrigin);
    const cancel = () => finish(false);
    const timer = setTimeout(cancel, 1800);
    const retry = setInterval(ping, 300);
    function finish(verified: boolean) {
      clearTimeout(timer);
      clearInterval(retry);
      window.removeEventListener('message', receive);
      signal.removeEventListener('abort', cancel);
      resolve(verified);
    }
    function receive(event: MessageEvent) {
      if (event.source === window.parent && event.origin === wrapperOrigin &&
          event.data?.ns === ready.ns && event.data.type === 'hello') finish(true);
    }
    window.addEventListener('message', receive);
    signal.addEventListener('abort', cancel, { once: true });
    ping();
  });
}

function sdkScript(signal: AbortSignal, failed: WeakSet<HTMLScriptElement>) {
  const current = sdkGlobal();
  if (current || signal.aborted) return Promise.resolve(current);
  return new Promise<ReturnType<typeof sdkGlobal>>(resolve => {
    const installed = Array.from(document.scripts).find(script => script.src === scriptUrl && !failed.has(script));
    const script = installed ?? document.createElement('script');
    function finish(sdk?: Partial<BilibiliToySDK>) {
      clearTimeout(timer);
      clearInterval(retry);
      signal.removeEventListener('abort', cancel);
      script.removeEventListener('load', ready);
      script.removeEventListener('error', cancel);
      if (!sdk) {
        failed.add(script);
        if (!installed) script.remove();
      }
      resolve(sdk);
    }
    const cancel = () => finish();
    const ready = () => {
      const sdk = sdkGlobal();
      if (sdk) finish(sdk);
    };
    const timer = setTimeout(() => finish(sdkGlobal()), 5000);
    const retry = setInterval(ready, 100);
    script.addEventListener('load', ready, { once: true });
    script.addEventListener('error', cancel, { once: true });
    signal.addEventListener('abort', cancel, { once: true });
    if (!installed) {
      script.async = true;
      script.src = scriptUrl;
      document.head.append(script);
    }
  });
}

function bounded<T>(call: () => Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  return new Promise(resolve => {
    if (signal.aborted) return resolve(undefined);
    function finish(value?: T) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      resolve(value);
    }
    const cancel = () => finish();
    const timer = setTimeout(cancel, 2500);
    signal.addEventListener('abort', cancel, { once: true });
    try { void call().then(finish, cancel); } catch { cancel(); }
  });
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function pixels(value: unknown, maximum = Infinity) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(maximum, Math.max(0, value)) : 0;
}

export function normalizeContainer(value: unknown): ToyContainerState | null {
  const state = record(value);
  const viewport = record(state.viewport);
  const width = pixels(viewport.width), height = pixels(viewport.height);
  const { orientation, deviceType } = state;
  if (width < 1 || height < 1 || (orientation !== 'landscape' && orientation !== 'portrait') ||
      typeof state.immersive !== 'boolean') return null;
  const safe = record(state.safeArea);
  const safeArea = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const edge of safeAreaEdges) {
    safeArea[edge] = pixels(safe[edge], (edge === 'top' || edge === 'bottom' ? height : width) / 2);
  }
  return {
    device: deviceType === 'phone' || deviceType === 'tablet' || deviceType === 'desktop' ? deviceType : 'unknown',
    orientation, immersive: state.immersive, width, height, safeArea,
  };
}

export class NativeToyPlatform implements ToyPlatform {
  private state = browserSurface;
  private readonly listeners = new Set<() => void>();
  private sdk?: Partial<BilibiliToySDK>;
  private loadSdk: () => Promise<Partial<BilibiliToySDK> | undefined> = async () => undefined;
  private readonly services = new BilibiliServices(() => this.loadSdk());
  readonly leaderboard = this.services;
  readonly cloud = this.services;
  readonly sharing = this.services;

  getSnapshot = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(state: ToyPlatformState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  async requestMode(mode: ContainerMode) {
    if (!this.state.canChangeMode || !this.sdk?.setContainerMode) throw new Error('Container control unavailable.');
    await this.sdk.setContainerMode(mode);
  }

  connect() {
    const host = hostedToy();
    const mark = (status: 'outside-host' | 'loading' | 'ready' | 'failed') => {
      document.documentElement.dataset.toySdk = status;
    };
    if (!host) {
      mark('outside-host');
      return;
    }
    const events = new AbortController();
    const { signal } = events;
    const stop = () => { events.abort(); this.sdk = undefined; this.loadSdk = async () => undefined; };
    const close = () => {
      if (signal.aborted) return;
      stop();
      this.publish({ container: null, lifecycle: 'closed', canChangeMode: false });
    };
    const cleanup = (off: () => void) => {
      const release = () => { try { off(); } catch { /* The host may already be closing. */ } };
      if (signal.aborted) release();
      else signal.addEventListener('abort', release, { once: true });
    };
    window.addEventListener('pagehide', event => { if (!event.persisted) close(); }, { signal });
    this.services.connect(signal);
    const app = /BiliApp/i.test(navigator.userAgent);
    let canRead = false, watching = false, canChange = false, listeningForClose = false;
    let changes = 0, latestRead = 0;
    const update = (value: unknown) => {
      const container = normalizeContainer(value);
      if (!container || signal.aborted) return;
      changes++;
      this.publish({ ...this.state, container, canChangeMode: watching && canChange });
    };
    const refresh = async () => {
      const sdk = this.sdk;
      if (!canRead || !sdk?.getContainerState || signal.aborted) return;
      const version = changes;
      const id = ++latestRead;
      const result = await bounded(() => sdk.getContainerState!(), signal);
      if (id === latestRead && version === changes) update(result);
    };
    let probing = false, nextProbe = 0, scheduledRetry = false;
    let probeTimer: ReturnType<typeof setTimeout>;
    const connectContainer = async (sdk: Partial<BilibiliToySDK>) => {
      if (!app || signal.aborted || probing || Date.now() < nextProbe ||
          (canRead && watching && canChange && listeningForClose)) return;
      probing = true;
      this.sdk = sdk;
      const probe = (ability: Ability) => bounded(() => sdk.isSupport!(ability), signal);
      // Close support is independent of the container mode capabilities.
      const watchClose = async () => {
        if (listeningForClose || !sdk.onPageClose || await probe('onPageClose') !== true || signal.aborted) return;
        try {
          cleanup(sdk.onPageClose(close));
          listeningForClose = true;
        } catch { /* Browser pagehide remains available. */ }
      };
      try {
        const [read, watch, change] = await Promise.all([
          canRead || probe('getContainerState'), watching || probe('onContainerChange'),
          canChange || probe('setContainerMode'), watchClose(),
        ]);
        if (signal.aborted) return;
        canRead = read === true && typeof sdk.getContainerState === 'function';
        canChange = change === true && typeof sdk.setContainerMode === 'function';
        if (!watching && watch === true && sdk.onContainerChange) {
          try {
            watching = true;
            cleanup(sdk.onContainerChange(update));
          } catch { watching = false; }
        }
        if (this.state.container && this.state.canChangeMode !== (watching && canChange)) {
          this.publish({ ...this.state, canChangeMode: watching && canChange });
        }
        void refresh();
      } finally {
        probing = false;
        nextProbe = Date.now() + 1000;
      }
      if (!scheduledRetry && !(canRead && watching && canChange && listeningForClose)) {
        scheduledRetry = true;
        probeTimer = setTimeout(() => void connectContainer(sdk).catch(() => {}), 1500);
      }
    };

    let wrapperConfirmed = host === true, retryAt = 0;
    let pending: Promise<Partial<BilibiliToySDK> | undefined> | undefined;
    const failedScripts = new WeakSet<HTMLScriptElement>();
    const acquire = () => {
      if (signal.aborted) return Promise.resolve(undefined);
      const current = wrapperConfirmed ? sdkGlobal() : undefined;
      if (current) return Promise.resolve(current);
      if (pending) return pending;
      if (Date.now() < retryAt) return Promise.reject(new RankError('sdkUnavailable'));
      mark('loading');
      pending = (async () => {
        wrapperConfirmed ||= await verifyWrapper(signal);
        const sdk = wrapperConfirmed ? await sdkScript(signal, failedScripts) : undefined;
        if (signal.aborted) return undefined;
        if (!sdk) throw new RankError('sdkUnavailable');
        return sdk;
      })().catch(() => {
        if (signal.aborted) return undefined;
        retryAt = Date.now() + 1000;
        mark('failed');
        throw new RankError('sdkUnavailable');
      }).finally(() => { pending = undefined; });
      return pending;
    };
    this.loadSdk = async () => {
      const sdk = await acquire();
      if (sdk && !signal.aborted) {
        mark('ready');
        if (!this.state.onlineAvailable && typeof sdk.getUserProfile === 'function' &&
            (typeof sdk.submitScore === 'function' || typeof sdk.getCloudStorage === 'function')) {
          this.publish({ ...this.state, onlineAvailable: true });
        }
        void connectContainer(sdk).catch(() => {});
      }
      return sdk;
    };
    const warm = () => { void this.loadSdk().catch(() => {}); };
    window.addEventListener('pageshow', event => {
      if (!event.persisted) return;
      warm();
      void refresh();
    }, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') warm();
    }, { signal });
    if (app) {
      let resizeTimer: ReturnType<typeof setTimeout>;
      window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => void refresh(), 180);
      }, { signal });
      signal.addEventListener('abort', () => { clearTimeout(resizeTimer); clearTimeout(probeTimer); }, { once: true });
    }
    warm();
    return stop;
  }
}
