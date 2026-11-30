import { RankError, rankFailure } from './leaderboard-contract';
import type { RankFailure } from './leaderboard-contract';
import type { CloudPlatform } from './player-services';
import { toyAccountKey } from './player-services';
import { requestTimeout, ToyRequestBudget } from './request-budget';

export type OnlineChoices = Readonly<{ rank: boolean; cloud: boolean }>;
export const offlineChoices: OnlineChoices = { rank: false, cloud: false };
type Account = { id: string; key: string };
type Status = 'idle' | 'connecting' | 'ready' | RankFailure;

function readChoices(key: string): Map<string, OnlineChoices> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (saved && typeof saved === 'object') {
      return new Map(Object.entries(saved).filter(([id, value]) => /^[a-f\d]{64}$/.test(id) && value &&
        typeof value.rank === 'boolean' && typeof value.cloud === 'boolean' && (value.rank || value.cloud)));
    }
  } catch { /* Automatic play is optional when storage is unavailable. */ }
  return new Map();
}

export class OnlinePlay {
  private readonly listeners = new Set<() => void>();
  private readonly saved: Map<string, OnlineChoices>;
  private readonly verifiedKeys = new Map<string, string>();
  private readonly preferenceKey: string;
  private readonly promptKey: string;
  private readonly restoreKey: string;
  private account?: Account;
  private operation?: AbortController;
  private version = 0;
  private menuActive = false;
  private restoreAttempted = false;
  private restoreBlocked = false;
  private snoozed = false;
  private status: Status = 'idle';

  constructor(private readonly profile: CloudPlatform | undefined, namespace: string, private readonly budget: ToyRequestBudget,
    private readonly apply: (accountId: string | undefined, choices: OnlineChoices) => void) {
    this.preferenceKey = `${namespace}.online.v1`;
    this.promptKey = `${namespace}.onlinePrompt.v1`;
    this.restoreKey = `${namespace}.onlineRestore.v1`;
    this.saved = readChoices(this.preferenceKey);
    try {
      this.snoozed = localStorage.getItem(this.promptKey) === 'seen';
      this.restoreBlocked = localStorage.getItem(this.restoreKey) === 'denied';
    }
    catch { /* An unavailable preference store does not prevent play. */ }
  }

  getSnapshot = () => this.version;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  get view() { return this.status; }
  get connected() { return !!this.account; }
  get choices() { return this.account ? this.saved.get(this.account.key) ?? offlineChoices : offlineChoices; }
  get prompt() { return !this.snoozed && !this.saved.size; }
  get busy() { return this.status === 'connecting' || this.budget.limited; }

  connect() {
    const off = this.profile?.subscribeSession(() => {
      this.account = undefined;
      this.apply(undefined, offlineChoices);
      // Native consent can itself change focus. Let the outstanding profile read return, then verify the new epoch.
      if (this.operation) return;
      this.status = 'idle';
      this.restoreAttempted = false;
      this.changed();
      this.restore();
    });
    const offBudget = this.budget.subscribe(() => { this.changed(); this.restore(); });
    const changes = new AbortController();
    if (typeof window !== 'undefined') window.addEventListener('storage', event => {
      if (event.key === this.restoreKey && event.newValue === 'denied') this.restoreBlocked = true;
      if (event.key !== this.preferenceKey) return;
      this.saved.clear();
      for (const [key, choices] of readChoices(this.preferenceKey)) this.saved.set(key, choices);
      if (this.account) this.apply(this.account.id, this.choices);
      else this.restore();
      this.changed();
    }, { signal: changes.signal });
    return () => { off?.(); offBudget(); changes.abort(); this.operation?.abort(); this.operation = undefined; };
  }

  setMenuActive(active: boolean) {
    this.menuActive = active;
    this.restore();
  }

  dismissPrompt = () => {
    this.snoozed = true;
    try { localStorage.setItem(this.promptKey, 'seen'); } catch { /* optional */ }
    this.changed();
  };

  authorize = (choices: OnlineChoices) => {
    if (!choices.rank && !choices.cloud) return;
    this.dismissPrompt();
    this.restoreBlocked = false;
    try { localStorage.removeItem(this.restoreKey); } catch { /* optional */ }
    this.load(choices);
  };

  choose(choices: OnlineChoices) {
    if (!this.account) return;
    this.status = 'ready';
    this.remember(this.account.key, choices);
    this.apply(this.account.id, choices);
    this.changed();
  }

  private remember(key: string, choices: OnlineChoices) {
    if (choices.rank || choices.cloud) this.saved.set(key, choices);
    else this.saved.delete(key);
    try { localStorage.setItem(this.preferenceKey, JSON.stringify(Object.fromEntries(this.saved))); } catch { /* optional */ }
  }

  suspend(feature: keyof OnlineChoices, id: string, reason: 'permission' | 'login' | 'session' | 'unsupported') {
    if (reason === 'permission' || reason === 'unsupported') {
      const key = this.verifiedKeys.get(id);
      if (!key) return;
      const choices = this.saved.get(key);
      if (!choices?.[feature]) return;
      const next = { ...choices, [feature]: false };
      this.remember(key, next);
      if (this.account?.id === id) {
        this.status = reason;
        this.apply(id, next);
      }
    } else {
      if (this.account?.id !== id) return;
      this.status = reason;
      this.restoreBlocked = true;
      this.account = undefined;
      this.apply(undefined, offlineChoices);
    }
    this.changed();
  }

  private restore() {
    if (!this.menuActive || this.restoreBlocked || this.restoreAttempted || this.account || !this.saved.size || this.busy) return;
    this.load();
  }

  private load(choices?: OnlineChoices) {
    const profile = this.profile;
    if (!profile || this.operation || this.budget.limited) return;
    this.restoreAttempted = true;
    let session = profile.session();
    const operation = this.operation = new AbortController();
    this.status = 'connecting';
    this.changed();
    const fail = (kind: RankFailure) => {
      if (this.operation !== operation) return;
      operation.abort();
      this.operation = undefined;
      this.status = kind;
      if (kind === 'permission' || kind === 'login') this.restoreBlocked = true;
      if (kind === 'permission') {
        // A denied profile cannot identify the account. Keep account preferences and suppress automatic prompts on this device.
        try { localStorage.setItem(this.restoreKey, 'denied'); } catch { /* optional */ }
      }
      if (kind === 'limited') this.budget.limit();
      this.changed();
    };
    const timer = setTimeout(() => fail('timeout'), requestTimeout);
    operation.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    void (async () => {
      const id = await profile.identity(operation.signal);
      if (!operation.signal.aborted && session !== profile.session()) {
        session = profile.session();
        if (await profile.identity(operation.signal) !== id) throw new RankError('session');
      }
      const key = await toyAccountKey(id);
      if (operation.signal.aborted) return;
      if (session !== profile.session()) throw new RankError('session');
      this.account = { id, key };
      this.verifiedKeys.set(id, key);
      this.operation = undefined;
      this.status = 'ready';
      if (choices) this.choose(choices);
      else {
        this.apply(id, this.choices);
        this.changed();
      }
    })().catch(error => fail(rankFailure(error))).finally(() => clearTimeout(timer));
  }

  private changed() {
    this.version++;
    for (const listener of this.listeners) listener();
  }
}
