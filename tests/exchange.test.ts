import { test, expect, afterEach } from 'vitest';
import { access, converted, decimal, equivalent, readMinor, snapshot, usdc } from '../src/exchange';
import { setRates } from '../src/currency';
import { SampleStore } from '../src/sample';

afterEach(() => setRates(null));
test('three currencies use fixed-point USDC and a frozen quote', () => {
  setRates({sourceAt:Date.now()/1000,perUsd:{NGN:1532.25,GHS:12.75}});
  for (const [code, input] of [['USD','2'],['GHS','25.50'],['NGN','3,064.50']] as const) {
    const q = snapshot(code);
    expect(q.fallback).toBe(false);
    expect(converted(readMinor(input)!,q)).toBe(20000000n);
    expect(equivalent(20000000n,q)).toBe(readMinor(input));
  }
  const naira = snapshot('NGN');
  expect(equivalent(converted(100001n, naira), naira)).toBe(100001n);
  const frozen = snapshot('GHS');
  setRates(null);
  expect(converted(1275n,frozen)).toBe(10000000n);
  expect(snapshot('GHS').fallback).toBe(true);
  expect(usdc(12345678n)).toBe('1.2345678 USDC');
  expect(decimal(111000n)).toBe('1,110.00');
});
test('reject malformed amounts and use explicit practice rates for stale data', () => {
  for (const input of ['0','1.000','-2','', '1e8','00,01','0.00','9999999999999']) expect(readMinor(input)).toBeNull();
  setRates({sourceAt:0,perUsd:{NGN:5}});
  expect(snapshot('NGN').fallback).toBe(true);
});
test('vault access is bounded by state, balance and emergency share', () => {
  const v = new SampleStore().vaults[0]!;
  expect(access(v,'deposit',32n,false).max).toBe(32n);
  expect(access(v,'withdraw',0n,false).max).toBe(0n);
  v.rule='strict';
  expect(access(v,'withdraw',0n,false).max).toBe(0n);
  v.rule='emergency'; v.percent=25;
  expect(access(v,'withdraw',0n,false).max).toBe(v.saved/4n);
  v.shareUsed=true;
  expect(access(v,'withdraw',0n,false).max).toBe(0n);
  v.rule='flexible';
  expect(access(v,'withdraw',0n,false).max).toBe(v.saved);
  expect(access(v,'withdraw',0n,true)).toEqual({kind:'open',max:v.saved});
  v.closed=true;
  expect(access(v,'withdraw',0n,true).max).toBe(0n);
});
