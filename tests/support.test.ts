import { describe, expect, it } from 'vitest';
import { oldApple, passkeyHost } from '../src/support';

describe('where a passkey can be made', () => {
  it('belongs to the real address, with or without www', () => {
    expect(passkeyHost('usedaybreak.org')).toBe('usedaybreak.org');
    expect(passkeyHost('www.usedaybreak.org')).toBe('usedaybreak.org');
    expect(passkeyHost('notusedaybreak.org')).toBe('notusedaybreak.org');
    expect(passkeyHost('breakday.onrender.com')).toBe('breakday.onrender.com');
  });
  it('leaves out iPhones that could make a different key later', () => {
    const ios = (v: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1`;
    expect(['17_6', '18_0', '18_3'].map(v => oldApple(ios(v), true))).toEqual([true, true, true]);
    expect(['18_4', '18_6', '26_1'].map(v => oldApple(ios(v), true))).toEqual([false, false, false]);
    expect(oldApple('Mozilla/5.0 (Linux; Android 15)', false)).toBe(false);
  });
});
