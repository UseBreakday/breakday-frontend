import { afterEach, expect, test, vi } from 'vitest';
import { ChainStore } from '../src/chain';
import { config } from '../src/config';

afterEach(() => { vi.unstubAllGlobals(); });

test.each([true, false])('rechecks account before funding, exists=%s', async exists => {
  const store = new ChainStore({address:'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',sign:async () => {throw new Error('unexpected signing');}});
  store.state = 'needs-account';
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    if (url.includes('/accounts/')) return Response.json({balances:[]}, {status:exists ? 200 : 404});
    throw new Error('stop before external services');
  });
  await expect(store.getTestMoney()).rejects.toThrow('stop before external services');
  expect(urls[0]).toContain('/accounts/');
  expect(urls[1]).toContain(exists ? '/paths/strict-receive' : config.friendbotUrl);
});
