import type { BranchLayout, RouteKind, RouteSide } from './core/branches';
import type { EncoreResult, OutroPhase } from './core/encore';

export type VolumeId = 'elsewhere' | 'daybreak' | 'descent' | 'orbit';
export const playModes = ['standard', 'sightseeing'] as const;
export type PlayMode = typeof playModes[number];
export const experienceModes = [...playModes, 'showcase'] as const;
export type ExperienceMode = typeof experienceModes[number];
export const difficulties = ['easy', 'normal', 'hard'] as const;
export type BaseDifficulty = typeof difficulties[number];
export type Difficulty = BaseDifficulty | 'impossible';
export const qualities = ['high', 'auto', 'low'] as const;
export type QualityTier = typeof qualities[number];
export const touchSensitivityRange = { min: 75, max: 200, step: 5, default: 160 } as const;
export type PauseReason = 'user' | 'background' | 'context' | 'pointer-lock' | 'orientation';
export type OrientationPreference = 'landscape' | 'portrait';
export type GamePhase = 'uninitialized' | 'initializing' | 'menu' | 'starting' | 'playing'
  | 'paused' | 'crash' | 'results' | 'unsupported' | 'error' | 'disposed';

export type FlightMessage =
  | { readonly id: 'mainComplete' | 'mainCompleteEncore' | 'prismShield' }
  | { readonly id: 'resonance'; readonly count: number }
  | { readonly id: 'lumen' | 'encorePassed' | 'precisionBonus' | 'nearMissBonus'; readonly points: number };

export type PlayerMessage = FlightMessage |
  { readonly id: 'fullscreenUnavailableNotice' | 'recoveringFlight' | 'recoveryBestIneligible' |
    'gateNeutralized' | 'mutedNotice' | 'soundOn' };

export interface RunResult {
  readonly title: 'ESCAPED' | 'TERMINATED';
  readonly accuracy: number;
  readonly rank: 'S' | 'A' | 'B' | 'C';
  readonly planned: number;
  readonly encountered: number;
  readonly passed: number;
  readonly precision: number;
  readonly nearMiss: number;
  readonly unreached: number;
  readonly neutralized: number;
  readonly route?: RouteKind;
  readonly encore?: EncoreResult;
}

export interface GameError {
  readonly kind: 'audio' | 'graphics' | 'runtime';
  readonly stage?: 'recovery';
  readonly message: 'audioStartFailed' | 'gameLoadFailed' | 'graphicsInitFailed' | 'contextPending' |
    'contextFailed' | 'webglUnavailable' | 'webglLimits' | 'graphicsUnsupportedDetail';
}

export interface LastRun {
  readonly score: number;
  readonly outcome: RunResult['title'];
  readonly encoreBonus?: number;
  readonly recovery?: boolean;
}

export interface LocalRecord {
  readonly best: number | null;
  readonly last: LastRun | null;
}

export interface GameSnapshot {
  readonly phase: GamePhase;
  readonly volumeId: VolumeId;
  readonly difficulty: Difficulty;
  readonly mode: ExperienceMode;
  readonly showcaseRoute: RouteKind;
  readonly score: number;
  readonly lives: number;
  readonly maxLives: number;
  readonly gatesPassed: number;
  readonly gatesTotal: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly progress: number;
  readonly section: string;
  readonly quality: QualityTier;
  readonly volume: number;
  readonly muted: boolean;
  readonly dynamicLights: boolean;
  readonly gateQualityDebug?: boolean;
  readonly immersiveMouse: boolean;
  readonly autoBoost: boolean;
  readonly error: GameError | null;
  readonly pauseReason: PauseReason | null;
  readonly result: RunResult | null;
  readonly localRecord: LocalRecord;
  readonly newBest: boolean;
  readonly speed: number;
  readonly boosting: boolean;
  readonly shield: boolean;
  readonly resonance: number;
  readonly route: RouteKind | null;
  readonly routeHint: BranchLayout | null;
  readonly hint: boolean;
  readonly message: PlayerMessage | null;
  readonly soundUnavailable: boolean;
  readonly outroPhase?: OutroPhase;
  readonly encore?: EncoreResult;
}

export interface GameOptions {
  volumeId: VolumeId;
  difficulty: Difficulty;
  mode: ExperienceMode;
  showcaseRoute?: RouteKind;
  showcaseSeed?: number;
  quality: QualityTier;
  volume: number;
  muted: boolean;
  dynamicLights?: boolean;
  immersiveMouse?: boolean;
  autoBoost?: boolean;
  compactViewport?: boolean;
  saveRecords?: boolean;
  runSeed?: number;
  diagnostics?: Diagnostics;
}

export interface Diagnostics {
  fixedTime: number | null;
  autoplay: boolean;
  god: boolean;
  align: boolean;
  boost: boolean;
  mobileQuality: boolean;
  post: boolean;
  record: boolean;
  debug: boolean;
  dof?: [aperture: number, maxBlur?: number];
  cursor?: [x: number, y: number];
  branchSide?: RouteSide;
}

export interface GameRuntime {
  initialize(canvas: HTMLCanvasElement, options: GameOptions): Promise<void>;
  start(silent?: boolean, gesture?: Event): Promise<void>;
  pause(reason: PauseReason): void;
  resume(silent?: boolean, gesture?: Event): Promise<void>;
  enableAudio(): Promise<void>;
  returnToMenu(): void;
  selectVolume(id: VolumeId): Promise<void>;
  setDifficulty(value: Difficulty): void;
  setMode(value: ExperienceMode): void;
  setShowcaseRoute(value: RouteKind): void;
  setQuality(value: QualityTier): Promise<void>;
  setVolume(value: number): void;
  setMuted(value: boolean): void;
  setDynamicLights(value: boolean): void;
  setImmersiveMouse(value: boolean): void;
  setAutoBoost(value: boolean): void;
  setTouchSensitivity(multiplier: number): void;
  getSnapshot(): GameSnapshot;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

export const initialSnapshot: GameSnapshot = Object.freeze({
  phase: 'uninitialized',
  volumeId: 'elsewhere',
  difficulty: 'normal',
  mode: 'standard',
  showcaseRoute: 'main',
  score: 0,
  lives: 2,
  maxLives: 2,
  gatesPassed: 0,
  gatesTotal: 0,
  combo: 0,
  maxCombo: 0,
  progress: 0,
  section: 'INTRO',
  quality: 'auto',
  volume: 0.8,
  muted: false,
  dynamicLights: false,
  immersiveMouse: false,
  autoBoost: false,
  error: null,
  pauseReason: null,
  result: null,
  localRecord: Object.freeze({ best: null, last: null }),
  newBest: false,
  speed: 24,
  boosting: false,
  shield: false,
  resonance: 0,
  route: null,
  routeHint: null,
  hint: false,
  message: null,
  soundUnavailable: false,
});
