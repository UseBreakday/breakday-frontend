import { beforeEach, expect, test, vi } from 'vitest';
import { drop, keep, seen, SeenStore } from '../src/offline';
import type { Store } from '../src/types';

const box = new Map<string, string>();
beforeEach(() => { box.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } }); });
const vault = { id: 1, kind: 'rent', name: '9n', target: 9000000000n, saved: 5n, createdAt: 1, openAt: 2, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null };
const store = { sample: false, address: 'GA', wallet: 12n, state: 'ready', vaults: [vault], gifts: [] } as unknown as Store;

test('money comes back exactly as it was', () => {
  keep({ ...store, vaults: [vault] } as unknown as Store, 7);
  expect(seen('GA')).toEqual({ address: 'GA', at: 7, wallet: 12n, state: 'ready', vaults: [vault], gifts: [] });
});
test('another wallet, the sample and a broken copy are never shown', () => {
  keep(store);
  expect(seen('GB')).toBeNull();
  drop();
  keep({ ...store, sample: true } as Store);
  expect(seen('GA')).toBeNull();
  for (const bad of ['{', '{"address":"GA","wallet":{"$n":"x"}}', '{}', '{"address":"GA"}', '{"address":"GA","at":1,"wallet":{"$n":"1"},"gifts":[],"vaults":[{"id":1}]}']) { box.set('breakday-seen', bad); expect(seen('GA')).toBeNull(); }
});
test('an old copy can only be looked at', async () => {
  keep({ ...store, vaults: [] } as unknown as Store);
  const s = new SeenStore(seen('GA')!);
  for (const act of [s.create, s.deposit, s.open, s.take, s.give, s.accept, s.contribute, s.askEarly]) await expect(act.call(s)).rejects.toThrow(/can’t change anything/);
});
test('an unavailable wallet does not erase cached vaults or become zero', () => {
  keep({...store, state:'unavailable', wallet:null});
  const cached = new SeenStore(seen('GA')!);
  expect(cached.wallet).toBeNull();
  expect(cached.vaults[0]?.saved).toBe(5n);
});
