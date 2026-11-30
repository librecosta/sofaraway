import { afterEach, expect, test, vi } from 'vitest';
import { resolveRunPolicy } from '../../app/game/core/run-policy';
import { SCORING_RULES_VERSION } from '../../app/game/core/scoring';
import type { RunSettlement } from '../../app/game/runtime/run-settlement';
import { LeaderboardClient } from '../../toy/leaderboard-client';
import { RankError } from '../../toy/leaderboard-contract';
import type { LeaderboardPlatform } from '../../toy/leaderboard-contract';
import { requestTimeout, ToyRequestBudget } from '../../toy/request-budget';

function settled(id: number, score = 1200): RunSettlement {
  return {
    id, scoringVersion: SCORING_RULES_VERSION,
    policy: resolveRunPolicy({ volumeId: 'elsewhere', mode: 'standard', difficulty: 'normal' }, {}, 'run'),
    result: { title: 'ESCAPED', accuracy: 1, rank: 'S', planned: 1, encountered: 1, passed: 1,
      unreached: 0, route: 'main', neutralized: 0, precision: 0, nearMiss: 0 },
    record: { outcome: 'ESCAPED', score },
  };
}

function fixture() {
  let session = 0;
  const listeners = new Set<() => void>();
  const platform = {
    session: () => session,
    subscribeSession(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    list: vi.fn<LeaderboardPlatform['list']>().mockResolvedValue([]),
    mine: vi.fn<LeaderboardPlatform['mine']>().mockResolvedValue({ ranked: false, rank: 0, score: 0 }),
    submit: vi.fn<LeaderboardPlatform['submit']>().mockResolvedValue(1200),
  } satisfies LeaderboardPlatform;
  const budget = new ToyRequestBudget();
  const client = new LeaderboardClient(platform, budget);
  const disconnect = client.connect();
  return {
    client, platform, budget, disconnect,
    changeSession() { session++; listeners.forEach(listener => listener()); },
  };
}

afterEach(() => vi.useRealTimers());

test('submits an opted-in live settlement once and deduplicates manual submit while verifying its owner', async () => {
  vi.useFakeTimers();
  const { client, platform, disconnect } = fixture();
  let finishIdentity!: (id: string) => void;
  const verify = vi.fn(() => new Promise<string>(resolve => { finishIdentity = resolve; }));
  const run = settled(2);
  try {
    client.started(1);
    client.setAutomatic({ id: 'pilot', verify });
    client.settled(settled(1));
    client.settled(run);
    expect(verify).not.toHaveBeenCalled();

    client.started(run.id);
    client.setAutomatic({ id: 'pilot', verify });
    client.settled(run);
    client.settled({ ...run });
    client.submit(run);
    expect(client.submission(run)).toEqual({ status: 'sending' });
    expect(verify).toHaveBeenCalledTimes(1);
    expect(platform.submit).not.toHaveBeenCalled();
    finishIdentity('pilot');
    await vi.advanceTimersByTimeAsync(0);
    client.submit(run);
    expect(platform.submit).toHaveBeenCalledExactlyOnceWith(1, 1200, expect.any(AbortSignal));
    expect(client.submission(run)).toEqual({ status: 'sent', best: 1200 });
  } finally { disconnect(); }
});

test.each(['owner', 'session', 'opt-out'] as const)('does not dispatch while the owner changes or opts out (%s)', async transition => {
  vi.useFakeTimers();
  const { client, platform, disconnect, changeSession } = fixture();
  let finishIdentity!: (id: string) => void;
  const verify = () => new Promise<string>(resolve => { finishIdentity = resolve; });
  const blocked = vi.fn();
  const run = settled(1);
  try {
    client.setAutomatic({ id: 'pilot', verify, blocked });
    client.started(run.id);
    client.settled(run);
    if (transition === 'session') changeSession();
    if (transition === 'opt-out') client.setAutomatic(undefined);
    finishIdentity(transition === 'owner' ? 'another-pilot' : 'pilot');
    await vi.advanceTimersByTimeAsync(0);
    expect(platform.submit).not.toHaveBeenCalled();
    if (transition === 'owner') expect(blocked).toHaveBeenCalledExactlyOnceWith('session');
    else expect(blocked).not.toHaveBeenCalled();
  } finally { disconnect(); }
});

test('disarms on denied consent and leaves a later flight eligible for explicit submission', async () => {
  vi.useFakeTimers();
  const { client, platform, disconnect } = fixture();
  const verify = vi.fn().mockResolvedValue('pilot');
  const blocked = vi.fn();
  platform.submit.mockRejectedValueOnce(new RankError('permission'));
  const first = settled(1);
  const next = settled(2);
  try {
    client.setAutomatic({ id: 'pilot', verify, blocked });
    client.started(first.id);
    client.settled(first);
    await vi.advanceTimersByTimeAsync(0);
    expect(blocked).toHaveBeenCalledExactlyOnceWith('permission');
    expect(client.submission(first)).toMatchObject({ status: 'failed', error: { kind: 'permission' } });

    client.started(next.id);
    client.settled(next);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(platform.submit).toHaveBeenCalledTimes(1);
    client.submit(next);
    await vi.advanceTimersByTimeAsync(0);
    expect(client.submission(next)?.status).toBe('sent');
  } finally { disconnect(); }
});

test('submits below the prior all-time best and observes the shared backoff without background retries', async () => {
  vi.useFakeTimers();
  const { client, platform, budget, disconnect } = fixture();
  const verify = vi.fn().mockResolvedValue('pilot');
  try {
    client.setAutomatic({ id: 'pilot', verify });
    const lower = settled(2, 1100);
    const earlyCrash: RunSettlement = { ...lower, result: { ...lower.result, title: 'TERMINATED', route: undefined },
      record: { ...lower.record, outcome: 'TERMINATED' } };
    for (const run of [settled(1), earlyCrash]) {
      client.started(run.id);
      client.settled(run);
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(platform.submit.mock.calls.map(([, score]) => score)).toEqual([1200, 1100]);
    budget.limit();
    const run = settled(3);
    client.started(run.id);
    client.settled(run);
    await vi.advanceTimersByTimeAsync(5000);
    expect(verify).toHaveBeenCalledTimes(2);
    expect(platform.submit).toHaveBeenCalledTimes(2);
    expect(client.canSubmit(client.submission(run))).toBe(true);
  } finally { disconnect(); }
});

test('reports explicit consent denial after a dialog invalidates the SDK epoch without applying a stale result', async () => {
  vi.useFakeTimers();
  const { client, platform, changeSession, disconnect } = fixture();
  const blocked = vi.fn();
  const verify = vi.fn().mockResolvedValue('pilot');
  let rejectSubmit!: (error: Error) => void;
  platform.submit.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSubmit = reject; }));
  const run = settled(1);
  try {
    client.setAutomatic({ id: 'pilot', verify, blocked });
    client.started(run.id);
    client.settled(run);
    await vi.advanceTimersByTimeAsync(0);
    expect(platform.submit).toHaveBeenCalledTimes(1);
    changeSession();
    rejectSubmit(new RankError('permission'));
    await vi.advanceTimersByTimeAsync(0);
    expect(blocked).toHaveBeenCalledExactlyOnceWith('permission');
    expect(client.submission(run)).toEqual({ status: 'failed', error: { kind: 'session', retryAt: Infinity } });
  } finally { disconnect(); }
});

test('a stalled identity lookup never writes and leaves the result available for manual retry', async () => {
  vi.useFakeTimers();
  const { client, platform, disconnect } = fixture();
  let finishIdentity!: (id: string) => void;
  const verify = () => new Promise<string>(resolve => { finishIdentity = resolve; });
  const run = settled(1);
  try {
    client.setAutomatic({ id: 'pilot', verify });
    client.started(run.id);
    client.settled(run);
    await vi.advanceTimersByTimeAsync(requestTimeout + 2000);
    expect(platform.submit).not.toHaveBeenCalled();
    expect(client.canSubmit(client.submission(run))).toBe(true);
    client.submit(run);
    finishIdentity('pilot');
    await vi.advanceTimersByTimeAsync(0);
    expect(platform.submit).toHaveBeenCalledTimes(1);
    expect(client.submission(run)?.status).toBe('sent');
  } finally { disconnect(); }
});
