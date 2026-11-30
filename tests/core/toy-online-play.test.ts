import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RankError } from '../../toy/leaderboard-contract';
import { OnlinePlay, offlineChoices } from '../../toy/online-play';
import { toyAccountKey } from '../../toy/player-services';
import { ToyRequestBudget } from '../../toy/request-budget';

const namespace = 'sofaraway.test';
const preference = `${namespace}.online.v1`;
const both = { rank: true, cloud: true };

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

function profile(id = 'pilot') {
  let session = 0;
  const listeners = new Set<() => void>();
  return {
    session: () => session,
    subscribeSession(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    change() { session++; for (const listener of listeners) listener(); },
    identity: vi.fn(async () => id),
    readCloud: vi.fn(async () => null), writeCloud: vi.fn(async () => {}),
  };
}

test('previews online setup without authorizing and restores choices only for the verified account', async () => {
  const host = profile();
  const apply = vi.fn();
  const first = new OnlinePlay(host, namespace, new ToyRequestBudget(), apply);
  const stop = first.connect();
  first.setMenuActive(true);
  expect(first.prompt).toBe(true);
  first.dismissPrompt();
  expect(host.identity).not.toHaveBeenCalled();
  expect(first.prompt).toBe(false);
  first.authorize(both);
  await vi.waitFor(() => expect(apply).toHaveBeenLastCalledWith('pilot', both));
  expect(JSON.parse(localStorage.getItem(preference)!)).toEqual({ [await toyAccountKey('pilot')]: both });
  stop();

  const restored = new OnlinePlay(host, namespace, new ToyRequestBudget(), apply);
  const disconnect = restored.connect();
  apply.mockClear();
  restored.setMenuActive(true);
  await vi.waitFor(() => expect(apply).toHaveBeenLastCalledWith('pilot', both));
  host.identity.mockResolvedValue('navigator');
  host.change();
  await vi.waitFor(() => expect(apply).toHaveBeenLastCalledWith('navigator', offlineChoices));
  restored.suspend('rank', 'pilot', 'permission');
  expect(JSON.parse(localStorage.getItem(preference)!)).toEqual({ [await toyAccountKey('pilot')]: { rank: false, cloud: true } });
  disconnect();
});

test('a consent window can change the host epoch, but consent is never applied to a different account', async () => {
  const host = profile();
  const apply = vi.fn();
  const client = new OnlinePlay(host, namespace, new ToyRequestBudget(), apply);
  const stop = client.connect();
  host.identity.mockImplementationOnce(async () => { host.change(); return 'pilot'; });
  client.authorize(both);
  await vi.waitFor(() => expect(apply).toHaveBeenLastCalledWith('pilot', both));
  expect(host.identity).toHaveBeenCalledTimes(2);
  host.identity.mockImplementationOnce(async () => { host.change(); return 'pilot'; }).mockResolvedValueOnce('navigator');
  client.authorize({ rank: true, cloud: false });
  await vi.waitFor(() => expect(client.view).toBe('session'));
  expect(apply).toHaveBeenLastCalledWith(undefined, offlineChoices);
  expect(JSON.parse(localStorage.getItem(preference)!)).toEqual({ [await toyAccountKey('pilot')]: both });
  stop();
});

test('automatic identity restore stops asking after permission is denied', async () => {
  localStorage.setItem(preference, JSON.stringify({ [await toyAccountKey('pilot')]: both }));
  const host = profile();
  host.identity.mockRejectedValue(new RankError('permission'));
  const client = new OnlinePlay(host, namespace, new ToyRequestBudget(), vi.fn());
  const stop = client.connect();
  client.setMenuActive(true);
  await vi.waitFor(() => expect(client.view).toBe('permission'));
  host.change();
  client.setMenuActive(false);
  client.setMenuActive(true);
  expect(host.identity).toHaveBeenCalledTimes(1);
  stop();

  const reloaded = new OnlinePlay(host, namespace, new ToyRequestBudget(), vi.fn());
  const disconnect = reloaded.connect();
  reloaded.setMenuActive(true);
  expect(host.identity).toHaveBeenCalledTimes(1);
  host.identity.mockResolvedValue('pilot');
  reloaded.authorize(both);
  await vi.waitFor(() => expect(reloaded.connected).toBe(true));
  expect(host.identity).toHaveBeenCalledTimes(2);
  disconnect();
});
