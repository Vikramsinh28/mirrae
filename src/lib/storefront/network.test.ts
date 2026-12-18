import { siteNetworkOf } from './network';

describe('siteNetworkOf', () => {
  test('gives the /48 that an IPv6 /64 rate limit key belongs to', () => {
    expect(siteNetworkOf('2001:db8:abcd:12::/64')).toBe('2001:db8:abcd::/48');
  });

  test('puts every /64 of one site in the same /48', () => {
    expect(siteNetworkOf('2001:db8:abcd:1::/64')).toBe(siteNetworkOf('2001:db8:abcd:ffff::/64'));
  });

  test.each(['203.0.113.9', 'unknown', ''])('has no wider network for %p', address => {
    expect(siteNetworkOf(address)).toBeNull();
  });
});
