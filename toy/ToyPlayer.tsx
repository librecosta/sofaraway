import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { GameViewport } from '../app/components/GameViewport';
import type { VolumeId } from '../app/game/contracts';
import { createPlayerSettings, readOrientationPreference, readPlayerOptions } from '../app/game/runtime/settings.client';
import { isCompactTouchDevice } from '../app/game/runtime/screen-orientation.client';
import { PlayerLocaleProvider, useLocalePreference } from '../app/i18n/PlayerLocale';
import { defaultLocaleFor } from '../app/i18n/player-text';
import { browserSurface, confirmContainerMode, safeAreaEdges } from './platform';
import type { ContainerMode, ToyContainerState, ToyPlatform } from './platform';
import { CompetitiveResult, LeaderboardButton, LeaderboardPanel } from './Leaderboard';
import { LeaderboardClient } from './leaderboard-client';
import { CloudSaveButton, CloudSavePanel } from './CloudSave';
import { CloudSaveClient } from './cloud-save';
import { ResultShareButton, ResultSharePanel } from './ResultShare';
import { ToyRequestBudget } from './request-budget';
import { OnlinePlay } from './online-play';
import './player.css';

type Startup = React.ComponentProps<typeof GameViewport>['startup'];

const defaultLocale = defaultLocaleFor('cn', 'bilibili');
const namespace = 'sofaraway.bilibili.sofaraway';
const settings = createPlayerSettings(__TOY_DEVELOPMENT__ ? namespace + '.dev' : namespace);

const copy = {
  en: { landscape: 'PLAY LANDSCAPE', enter: 'ENTER IMMERSIVE', exit: 'EXIT IMMERSIVE',
    pending: 'Changing display mode…', failed: 'The container did not confirm the display change. You can keep playing.',
    start: 'START', closed: 'The Toy container has closed.' },
  'zh-CN': { landscape: '横屏游玩', enter: '进入沉浸模式', exit: '退出沉浸模式',
    pending: '正在切换显示模式…', failed: '容器未确认显示模式切换，仍可继续游玩。',
    start: '开始', closed: '玩具容器已关闭。' },
};
const getBrowserSurface = () => browserSurface;
const subscribeBrowser = () => () => {};
const launchModeTimeout = 800;

function phoneDevice(device?: ToyContainerState['device']) {
  if (device && device !== 'unknown') return device === 'phone';
  return isCompactTouchDevice() || /\biPhone\b|\bAndroid\b.*\bMobile\b/i.test(navigator.userAgent);
}

export function ToyPlayer({ platform, startup }: { platform?: ToyPlatform; startup?: Startup }) {
  const [volume, chooseVolume] = useState<VolumeId>('elsewhere');
  const preference = useLocalePreference(settings, defaultLocale);
  const [orientation, setOrientation] = useState(() => readOrientationPreference(settings));
  const { container, lifecycle, canChangeMode, onlineAvailable } = useSyncExternalStore(
    platform?.subscribe ?? subscribeBrowser, platform?.getSnapshot ?? getBrowserSurface);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [menuReady, setMenuReady] = useState(false);
  const request = useRef<AbortController | null>(null);
  const hasStartup = !!startup;
  const opening = useRef(hasStartup);
  const revealed = useRef(false);
  const text = copy[preference.locale];
  const touch = container?.device === 'phone' || container?.device === 'tablet';
  const compactLandscape = touch && container.orientation === 'landscape' &&
    (container.device === 'phone' || container.height <= 450);

  useEffect(() => { document.documentElement.lang = preference.locale; }, [preference.locale]);
  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (!hasStartup || menuReady) return;
    const events = new AbortController();
    const closeWindow = () => { opening.current = false; events.abort(); };
    document.addEventListener('pointerdown', closeWindow, { capture: true, signal: events.signal });
    document.addEventListener('keydown', closeWindow, { capture: true, signal: events.signal });
    return () => events.abort();
  }, [hasStartup, menuReady]);
  useLayoutEffect(() => {
    if (!container) return;
    const style = document.documentElement.style;
    style.setProperty('--container-width', `${container.width}px`);
    style.setProperty('--container-height', `${container.height}px`);
    for (const edge of safeAreaEdges) style.setProperty(`--safe-area-${edge}`, `${container.safeArea[edge]}px`);
    return () => {
      style.removeProperty('--container-width');
      style.removeProperty('--container-height');
      for (const edge of safeAreaEdges) style.removeProperty(`--safe-area-${edge}`);
    };
  }, [container]);

  async function changeMode(mode: ContainerMode, automatic = false) {
    if (!platform || request.current || lifecycle !== 'active') return;
    const operation = new AbortController();
    request.current = operation;
    setFailed(false);
    setPending(true);
    const confirmed = await confirmContainerMode(platform, mode, operation.signal, automatic ? launchModeTimeout : undefined);
    if (operation.signal.aborted) return;
    request.current = null;
    setPending(false);
    setFailed(!confirmed && !automatic);
  }

  useLayoutEffect(() => {
    if (!opening.current || lifecycle !== 'active' || document.hidden || orientation !== 'landscape' ||
        container?.device !== 'phone' || !canChangeMode) return;
    opening.current = false;
    if (container.orientation !== 'landscape') void changeMode({ orientation: 'landscape', immersive: true }, true);
  });

  useLayoutEffect(() => {
    // Wait only for a mode request already sent during loading. Apply the confirmed layout before revealing it.
    if (!startup || !menuReady || pending || lifecycle === 'closed' || revealed.current) return;
    revealed.current = true;
    startup.ready();
  }, [menuReady, pending, lifecycle, startup]);

  const menuStartup = useMemo(() => startup && {
    ...startup,
    ready() {
      opening.current = false;
      setMenuReady(true);
    },
  }, [startup]);

  const active = container?.immersive ?? false;
  const prepareLandscape = orientation === 'landscape' && container?.orientation !== 'landscape';
  const action = touch && canChangeMode ? {
    active, pending,
    label: prepareLandscape ? text.landscape : active ? text.exit : text.enter,
    toggle: () => {
      if (prepareLandscape) void changeMode({ orientation: 'landscape', immersive: true });
      else if (active) void changeMode({ orientation: 'portrait', immersive: false });
      else void changeMode({ orientation, immersive: true });
    },
  } : undefined;
  const direction = action ? {
    value: orientation, pending,
    choose(value: typeof orientation) {
      if (request.current) return;
      setOrientation(value);
      settings.save('orientation', value);
      void changeMode({ orientation: value, immersive: value === 'landscape' });
    },
  } : undefined;

  if (lifecycle === 'closed') return <p className="toy-closed" role="status">{text.closed}</p>;

  return <PlayerLocaleProvider {...preference}>
    <PlayerWithServices platform={platform} onlineAvailable={onlineAvailable} volume={volume} chooseVolume={chooseVolume} startup={menuStartup}
      display={{ touch, touchSensitivity: phoneDevice(container?.device), compactLandscape,
        startLabel: touch ? text.start : undefined, orientation: direction, action,
        status: pending ? text.pending : failed ? text.failed : undefined }} />
  </PlayerLocaleProvider>;
}

function PlayerWithServices({ platform, onlineAvailable, volume, chooseVolume, display, startup }: {
  platform?: ToyPlatform; volume: VolumeId; chooseVolume(volume: VolumeId): void;
  onlineAvailable?: boolean;
  display: React.ComponentProps<typeof GameViewport>['display'];
  startup?: Startup;
}) {
  const [{ ranks, cloud, online }] = useState(() => {
    const budget = new ToyRequestBudget();
    const ranks = new LeaderboardClient(platform?.leaderboard, budget);
    const profile = platform?.cloud;
    const cloud = new CloudSaveClient(profile, settings.namespace, budget, (id, reason) => online.suspend('cloud', id, reason));
    const online = new OnlinePlay(profile, settings.namespace, budget, (id, choices) => {
      ranks.setAutomatic(id && choices.rank && profile ? {
        id, verify: signal => profile.identity(signal), blocked: reason => online.suspend('rank', id, reason),
      } : undefined);
      cloud.setAutomatic(choices.cloud ? id : undefined);
    });
    return { ranks, cloud, online };
  });
  useEffect(() => ranks.connect(), [ranks]);
  useEffect(() => cloud.connect(), [cloud]);
  useEffect(() => online.connect(), [online]);

  function launch() {
    const device = platform?.getSnapshot().container?.device;
    return { options: readPlayerOptions(settings, volume, { defaultQuality: phoneDevice(device) ? 'high' : 'auto' }) };
  }

  return <GameViewport settings={settings} volume={volume} chooseVolume={chooseVolume} surface={platform} display={display} startup={startup}
    launch={launch} extension={{
      started: id => { ranks.started(id); cloud.started(id); },
      settled: run => { ranks.settled(run); cloud.settled(run); },
      menu: (open, initialVolume, ready) => <>
        <LeaderboardButton open={() => open(close => <LeaderboardPanel client={ranks} initialVolume={initialVolume} close={close} />)} />
        <CloudSaveButton online={online} offer={ready && !!onlineAvailable && !display?.action?.pending}
          open={() => open(close => <CloudSavePanel client={cloud} online={onlineAvailable ? online : undefined} close={close} />)} />
      </>,
      results: (run, snapshot, open) => <div key={run.id}>
        <CompetitiveResult client={ranks} run={run} snapshot={snapshot} />
        <ResultShareButton run={run} open={() => open(close => <ResultSharePanel run={run} platform={platform?.sharing} close={close} />)} />
      </div>,
    }} />;
}
