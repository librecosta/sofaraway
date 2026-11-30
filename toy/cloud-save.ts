import type { Difficulty, VolumeId } from '../app/game/contracts';
import { SCORING_RULES_VERSION } from '../app/game/core/scoring';
import { VOLUMES } from '../app/game/core/volumes';
import { bestCourse, RunRecordStore, totalRunScore } from '../app/game/runtime/records.client';
import type { PersonalBest } from '../app/game/runtime/records.client';
import type { RunSettlement } from '../app/game/runtime/run-settlement';
import { isSdkScore, RankError, rankFailure } from './leaderboard-contract';
import type { RankFailure } from './leaderboard-contract';
import type { CloudPlatform } from './player-services';
import { toyAccountKey } from './player-services';
import { requestTimeout, retryBackoff, ToyRequestBudget } from './request-budget';

const maxDocumentLength = 4096;
const maxBests = 16;
const keyOf = ({ volume, difficulty }: PersonalBest) => `${volume}/${difficulty}`;
const volumes: readonly string[] = VOLUMES.map(volume => volume.id);
const validScore = (score: unknown): score is number => isSdkScore(score) && score >= 0;
class IncompatibleSave extends Error {}
class LocalSaveUnavailable extends Error {}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RankError('invalid');
  return value as Record<string, unknown>;
}

export function decodeCloudBests(raw: string | null): PersonalBest[] {
  if (raw === null) return [];
  if (raw.length > maxDocumentLength) throw new RankError('invalid');
  let data: unknown;
  try { data = JSON.parse(raw); } catch { throw new RankError('invalid'); }
  const { version, scoringVersion, bests } = object(data);
  if (!Number.isSafeInteger(version) || typeof scoringVersion !== 'string') throw new RankError('invalid');
  if (version !== 1 || scoringVersion !== SCORING_RULES_VERSION) throw new IncompatibleSave();
  if (!Array.isArray(bests) || bests.length > maxBests) throw new RankError('invalid');
  const seen = new Set<string>();
  return bests.map(item => {
    const { volume, difficulty, course, best } = object(item);
    if (typeof volume !== 'string' || !volumes.includes(volume) || typeof difficulty !== 'string' ||
      typeof course !== 'string' || !validScore(best)) throw new RankError('invalid');
    const entry = { volume: volume as VolumeId, difficulty: difficulty as Difficulty, course, best };
    if (bestCourse(entry.volume, entry.difficulty) !== course) throw new IncompatibleSave();
    const key = keyOf(entry);
    if (seen.has(key)) throw new RankError('invalid');
    seen.add(key);
    return entry;
  });
}

export function encodeCloudBests(bests: readonly PersonalBest[]) {
  return JSON.stringify({ version: 1, scoringVersion: SCORING_RULES_VERSION, bests });
}

export function settledBest(run: RunSettlement): PersonalBest | undefined {
  const { policy, result, record } = run;
  if (run.scoringVersion !== SCORING_RULES_VERSION || !policy.recordsEligible || !policy.scoring ||
    policy.mode !== 'standard' || !policy.interactiveRandomRun || policy.showcaseRoute !== null ||
    policy.allowSimulationDiagnostics || record.recovery || result.neutralized || result.encore?.neutralized ||
    record.outcome !== result.title || record.encoreBonus !== result.encore?.bonusScore ||
    !validScore(record.score) || record.encoreBonus !== undefined && !validScore(record.encoreBonus)) return;
  const { volumeId: volume, difficulty } = policy;
  const course = bestCourse(volume, difficulty);
  const best = totalRunScore(record);
  if (course && validScore(best)) return { volume, difficulty, course, best };
}

type Failure = RankFailure | 'incompatible' | 'localStorage';
type CloudState = { status: 'idle' | 'syncing' | 'ready' } | { status: 'failed'; reason: Failure };
type Account = { id: string; store: RunRecordStore };
type AutomaticSync = { id: string; queued?: 'event' | 'retry' };
type SyncOperation = { controller: AbortController; automation?: AutomaticSync; sessionChanged?: boolean };

async function accountStore(namespace: string, id: string) {
  return new RunRecordStore(`${namespace}.cloud.${await toyAccountKey(id)}`);
}

export class CloudSaveClient {
  private readonly listeners = new Set<() => void>();
  private session: number | undefined;
  private account?: Account;
  private activeRun?: { id: number; owner: string };
  private pendingOwner?: string;
  private readonly pending = new Map<string, PersonalBest>();
  private automation?: AutomaticSync;
  private operation?: SyncOperation;
  private timeout?: ReturnType<typeof setTimeout>;
  private wake?: ReturnType<typeof setTimeout>;
  private retryAt = 0;
  private failures = 0;
  private version = 0;
  private bests: readonly PersonalBest[] = [];
  private state: CloudState = { status: 'idle' };

  constructor(private readonly platform: CloudPlatform | undefined, private readonly namespace: string,
    private readonly budget: ToyRequestBudget,
    private readonly authorizationFailed?: (id: string, reason: 'login' | 'permission' | 'session' | 'unsupported') => void) {}

  getSnapshot = () => this.version;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  get view() { return this.state; }
  get scores() { return this.bests; }
  get authorized() { return !!this.account; }
  get automatic() { return !!this.automation; }
  get available() { return !!this.platform; }
  get limited() { return this.budget.limited; }
  get canSync() { return this.available && !this.limited && !this.operation && Date.now() >= this.retryAt; }

  private changed() {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  connect() {
    const update = () => this.syncSession();
    this.session = this.platform?.session();
    const off = this.platform?.subscribeSession(update);
    const offBudget = this.budget.subscribe(() => {
      this.changed();
      this.flushAutomatic();
    });
    return () => {
      off?.();
      offBudget();
      this.automation = undefined;
      this.clearAccount();
      this.clearPending();
      this.operation?.controller.abort();
      clearTimeout(this.wake);
      clearTimeout(this.timeout);
    };
  }

  private clearAccount() {
    this.account = undefined;
    this.activeRun = undefined;
    this.bests = [];
  }

  private clearPending() {
    this.pendingOwner = undefined;
    this.pending.clear();
  }

  private syncSession() {
    const session = this.platform?.session();
    if (this.session === session) return;
    this.session = session;
    if (this.operation) {
      this.operation.sessionChanged = true;
      this.operation.controller.abort();
    }
    clearTimeout(this.timeout);
    if (this.automation) this.clearPending();
    this.automation = undefined;
    this.clearAccount();
    clearTimeout(this.wake);
    this.retryAt = this.failures = 0;
    this.state = { status: 'idle' };
    this.changed();
  }

  setAutomatic = (accountId: string | undefined) => {
    this.syncSession();
    if (accountId === this.automation?.id) return;
    if (this.operation?.automation) {
      this.operation.controller.abort();
      clearTimeout(this.timeout);
      this.state = { status: 'idle' };
    }
    this.automation = accountId && this.platform ? { id: accountId, queued: 'event' } : undefined;
    if (accountId && this.account && this.account.id !== accountId) this.clearAccount();
    if (accountId && this.pendingOwner !== accountId) this.clearPending();
    this.changed();
    this.flushAutomatic();
  };

  private flushAutomatic() {
    const automation = this.automation;
    if (automation?.queued && this.canSync) {
      const retrying = automation.queued === 'retry';
      automation.queued = undefined;
      this.startSync(automation, retrying);
    }
  }

  started = (id: number) => {
    this.syncSession();
    const owner = this.automation?.id ?? this.account?.id;
    this.activeRun = owner ? { id, owner } : undefined;
  };

  settled = (run: RunSettlement) => {
    this.syncSession();
    const owner = this.automation?.id ?? this.account?.id;
    if (!owner || this.activeRun?.id !== run.id || this.activeRun.owner !== owner) return;
    this.activeRun = undefined;
    const entry = settledBest(run);
    if (!entry) return;
    if (this.pendingOwner !== owner) this.clearPending();
    this.pendingOwner = owner;
    const key = keyOf(entry);
    const knownBest = this.account?.id === owner ? this.bests.find(score => keyOf(score) === key)?.best : undefined;
    if (entry.best <= Math.max(knownBest ?? -1, this.pending.get(key)?.best ?? -1)) return;
    this.pending.set(key, entry);
    if (this.automation) {
      this.automation.queued = 'event';
      this.flushAutomatic();
    }
  };

  sync = () => {
    this.syncSession();
    this.startSync();
  };

  private startSync(automation?: AutomaticSync, retrying = false) {
    const platform = this.platform;
    if (!platform || !this.canSync) return;
    const controller = new AbortController();
    const { signal } = controller;
    const operation: SyncOperation = this.operation = { controller, automation };
    this.state = { status: 'syncing' };
    const retry = (reason: Failure) => {
      if (!automation || retrying || !this.pending.size || automation.queued) return;
      if (reason === 'limited' || reason === 'network' || reason === 'timeout') automation.queued = 'retry';
    };
    this.timeout = setTimeout(() => {
      controller.abort();
      retry('timeout');
      this.fail('timeout');
    }, requestTimeout);
    this.changed();

    const checkSession = () => {
      this.syncSession();
      if (signal.aborted) throw new RankError('session');
      if (this.budget.limited) throw new RankError('limited');
    };
    void (async () => {
      const id = await platform.identity(signal);
      checkSession();
      if (automation && id !== automation.id) throw new RankError('session');
      if (this.account && this.account.id !== id) this.clearAccount();
      if (this.pendingOwner !== id) this.clearPending();
      const remote = decodeCloudBests(await platform.readCloud(signal));
      checkSession();
      const store = this.account?.store ?? await accountStore(this.namespace, id);
      checkSession();
      // An SDK response can outlive an account switch. Verify ownership before persisting any Best.
      if (await platform.identity(signal) !== id) {
        this.clearAccount();
        throw new RankError('session');
      }
      checkSession();
      const candidates = new Map(this.pending);
      if (automation) automation.queued = undefined;
      const scores = await store.mergeBests([...remote, ...candidates.values()], signal);
      checkSession();
      if (!scores) throw new LocalSaveUnavailable();
      if (scores.some(entry => !validScore(entry.best))) throw new RankError('invalid');
      this.account = { id, store };
      this.bests = scores;

      const previous = new Map(remote.map(entry => [keyOf(entry), entry.best]));
      // An automatic opening read does not write local history back to the server.
      const additions = automation ? [...candidates.values()] : scores;
      if (additions.some(entry => entry.best > (previous.get(keyOf(entry)) ?? -1))) {
        // SDK writes take no account argument or revision. Keep one outstanding write and recheck the session.
        if (await platform.identity(signal) !== id) {
          this.clearAccount();
          throw new RankError('session');
        }
        checkSession();
        await platform.writeCloud(encodeCloudBests(scores), signal);
        checkSession();
      }
      for (const [key, entry] of candidates) if (this.pending.get(key) === entry) this.pending.delete(key);
      this.failures = 0;
      this.state = { status: 'ready' };
    })().catch(error => {
      this.syncSession();
      const reason = error instanceof IncompatibleSave ? 'incompatible'
        : error instanceof LocalSaveUnavailable ? 'localStorage' : rankFailure(error);
      if (signal.aborted) {
        if (automation && operation.sessionChanged && reason === 'permission') {
          this.authorizationFailed?.(automation.id, reason);
        }
        return;
      }
      if (reason === 'session' || reason === 'login' || reason === 'permission') this.clearAccount();
      if (automation && (reason === 'session' || reason === 'login' || reason === 'permission' || reason === 'unsupported')) {
        this.automation = undefined;
        this.clearPending();
        this.authorizationFailed?.(automation.id, reason);
      }
      retry(reason);
      this.fail(reason);
    }).finally(() => {
      clearTimeout(this.timeout);
      this.operation = undefined;
      this.changed();
      this.flushAutomatic();
    });
  }

  private fail(reason: Failure) {
    this.retryAt = reason === 'limited' ? this.budget.limited ? this.budget.retryAt : this.budget.limit()
      : Date.now() + retryBackoff(++this.failures);
    this.state = { status: 'failed', reason };
    clearTimeout(this.wake);
    this.wake = setTimeout(() => {
      this.changed();
      this.flushAutomatic();
    }, Math.max(1, Math.ceil(this.retryAt - Date.now())));
    this.changed();
  }
}
