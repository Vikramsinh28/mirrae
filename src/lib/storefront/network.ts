/** The wider network an address belongs to, for limits that one caller cannot escape by changing address. */

const IPV6_SUBNET_KEY = /^([0-9a-f]{1,4}):([0-9a-f]{1,4}):([0-9a-f]{1,4}):[0-9a-f]{1,4}::\/64$/;

/**
 * The /48 of an IPv6 rate limit key (see `clientIp`). One site can hold a whole /48, which is 65,536 /64s:
 * enough to fill the per-address table, which then refuses every new caller. Null for IPv4 and unknown addresses.
 */
export function siteNetworkOf(address: string): string | null {
  const groups = IPV6_SUBNET_KEY.exec(address);
  return groups ? `${groups[1]}:${groups[2]}:${groups[3]}::/48` : null;
}
