import { Networks } from '@stellar/stellar-sdk';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it('rejects a Mainnet passphrase at configuration time', async () => {
  vi.resetModules();
  vi.stubEnv('VITE_NETWORK_PASSPHRASE', Networks.PUBLIC);
  await expect(import('../src/config')).rejects.toThrow('Testnet only');
});
it('accepts only the configured Testnet passphrase', async () => {
  vi.resetModules();
  vi.stubEnv('VITE_NETWORK_PASSPHRASE', Networks.TESTNET);
  const { config } = await import('../src/config');
  expect(config.passphrase).toBe(Networks.TESTNET);
});
