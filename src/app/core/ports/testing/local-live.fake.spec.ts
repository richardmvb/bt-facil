import { describe, expect, it } from 'vitest';
import { localLiveContract, tvCodeContract } from './local-live.contract';
import { FakeLocalLive } from './local-live.fake';

localLiveContract('FakeLocalLive', () => {
  const fake = new FakeLocalLive();
  return { port: fake, given: (token, snapshot) => fake.given(token, snapshot), fail: (code) => fake.fail(code) };
});

tvCodeContract('FakeLocalLive', () => {
  const fake = new FakeLocalLive();
  return {
    port: fake,
    givenCreated: (code) => fake.nextTvCode(code),
    givenRedeemable: (code, readToken) => fake.givenTvCode(code, readToken),
    fail: (code) => fake.fail(code),
  };
});

describe('FakeLocalLive TV codes', () => {
  it('a code works once, like the server', async () => {
    const fake = new FakeLocalLive();
    const { code } = await fake.createTvCode('write-1', 'read-1');
    expect(await fake.redeemTvCode(code)).toBe('read-1');
    expect(await fake.redeemTvCode(code)).toBeNull();
  });

  it('an expired code is gone, and a malformed one is refused', async () => {
    const fake = new FakeLocalLive();
    const { code } = await fake.createTvCode('write-1', 'read-1');
    fake.expireTvCode(code);
    expect(await fake.redeemTvCode(code)).toBeNull();
    await expect(fake.redeemTvCode('12ab')).rejects.toThrow('invalid_tv_code');
  });
});
