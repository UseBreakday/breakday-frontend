import { ledger } from './ledger';
import type { xdr } from '@stellar/stellar-sdk';
import { afterEach, expect, test, vi } from 'vitest';
import { ChainStore } from '../src/chain';
import { config } from '../src/config';

afterEach(() => { vi.unstubAllGlobals(); });

test.each([true, false])('rechecks account before funding, exists=%s', async exists => {
  const getLedgerEntries = vi.fn(async (...keys: xdr.LedgerKey[]) => ledger(exists ? keys : [], null));
  const store = new ChainStore({address:'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',sign:async () => {throw new Error('unexpected signing');}}, { getLedgerEntries } as never);
  store.state = 'needs-account';
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    if (url.includes('/paths/')) return new Response(null, {status:500});
    throw new Error('stop before external services');
  });
  await expect(store.getTestMoney()).rejects.toThrow(exists ? 'quotes are temporarily unavailable' : 'stop before external services');
  expect(getLedgerEntries).toHaveBeenCalledOnce();
  expect(urls[0]).toContain(exists ? '/paths/strict-receive' : config.friendbotUrl);
});
