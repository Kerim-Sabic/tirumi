/**
 * @vitest-environment node
 *
 * The webhook address check (supabase/functions/connector-dispatch/target.ts): every refused range, IPv6 forms,
 * uppercase hosts, and that a public https address passes. Text only: no name is resolved, no request is made.
 */
import { describe, expect, it } from 'vitest';
import { parseIPv6, TARGET_REFUSED, webhookTargetProblem } from '../../../supabase/functions/connector-dispatch/target.ts';

const refused = (u: string) => expect(webhookTargetProblem(u), u).toBe(TARGET_REFUSED);
const allowed = (u: string) => expect(webhookTargetProblem(u), u).toBeNull();

describe('public https addresses pass', () => {
  it('a public host name and a public IPv4 and IPv6 literal', () => {
    allowed('https://till.example/tirumi/events');
    allowed('https://hooks.some-till.co.uk:8443/a/b?c=d');
    allowed('https://8.8.8.8/hook');
    allowed('https://[2606:4700:4700::1111]/hook');
  });

  it('upper-case schemes and hosts are read the same way', () => {
    allowed('HTTPS://TILL.EXAMPLE/hook');
    allowed('https://Till.Example./hook');
    refused('HTTPS://LOCALHOST/hook');
    refused('https://LocalHost./hook');
    refused('https://[::1]/hook');
  });
});

describe('scheme', () => {
  it('only https is allowed: http, ftp, file and garbage are refused', () => {
    refused('http://till.example/hook');
    refused('http://8.8.8.8/hook');
    refused('ftp://till.example/hook');
    refused('file:///etc/passwd');
    refused('not a url');
    refused('');
  });
});

describe('host names', () => {
  it('localhost and anything under it, and the local-only suffixes', () => {
    refused('https://localhost/hook');
    refused('https://localhost:8787/hook');
    refused('https://api.localhost/hook');
    refused('https://printer.local/hook');
    refused('https://metadata.google.internal/computeMetadata/v1/');
    refused('https://box.localdomain/hook');
  });

  it('a single label (no dot) is not a public name', () => {
    refused('https://intranet/hook');
    refused('https://router/hook');
  });
});

describe('IPv4 literals', () => {
  it('127/8 loopback, including the forms the URL parser canonicalises', () => {
    refused('https://127.0.0.1/hook');
    refused('https://127.255.255.254/hook');
    refused('https://127.1/hook');          // the parser makes this 127.0.0.1
    refused('https://2130706433/hook');     // 127.0.0.1 as one number
    refused('https://0x7f.0.0.1/hook');     // hexadecimal octet
  });

  it('0/8, 10/8, 172.16/12, 192.168/16', () => {
    refused('https://0.0.0.0/hook');
    refused('https://0.1.2.3/hook');
    refused('https://10.0.0.1/hook');
    refused('https://10.255.255.255/hook');
    refused('https://172.16.0.1/hook');
    refused('https://172.31.255.255/hook');
    allowed('https://172.15.255.255/hook'); // just outside 172.16/12
    allowed('https://172.32.0.1/hook');
    refused('https://192.168.1.10/hook');
    allowed('https://192.169.0.1/hook');
  });

  it('169.254/16 link-local, where cloud metadata lives', () => {
    refused('https://169.254.169.254/latest/meta-data/');
    refused('https://169.254.0.1/hook');
    allowed('https://169.253.0.1/hook');
  });

  it('shared, benchmarking, documentation and reserved ranges', () => {
    refused('https://100.64.0.1/hook');     // 100.64/10
    refused('https://100.127.255.255/hook');
    allowed('https://100.128.0.1/hook');
    refused('https://192.0.0.5/hook');
    refused('https://192.0.2.5/hook');
    refused('https://198.18.0.1/hook');     // 198.18/15
    refused('https://198.19.255.255/hook');
    allowed('https://198.20.0.1/hook');
    refused('https://198.51.100.7/hook');
    refused('https://203.0.113.7/hook');
    refused('https://224.0.0.1/hook');      // multicast
    refused('https://255.255.255.255/hook');
  });

  it('an octet above 255 is refused as not an address', () => {
    refused('https://256.1.1.1/hook');
  });
});

describe('IPv6 literals', () => {
  it('unspecified, loopback and the IPv4 forms that carry a private address', () => {
    refused('https://[::]/hook');
    refused('https://[::1]/hook');
    refused('https://[::ffff:127.0.0.1]/hook');   // IPv4-mapped, parser writes it in hex
    refused('https://[::ffff:10.1.2.3]/hook');
    refused('https://[::ffff:192.168.0.1]/hook');
    refused('https://[::127.0.0.1]/hook');        // IPv4-compatible
    refused('https://[64:ff9b::a00:1]/hook');     // NAT64 for 10.0.0.1
    allowed('https://[::ffff:8.8.8.8]/hook');
    allowed('https://[64:ff9b::808:808]/hook');   // NAT64 for 8.8.8.8
  });

  it('unique local fc00::/7, link-local fe80::/10, site-local fec0::/10, multicast ff00::/8', () => {
    refused('https://[fc00::1]/hook');
    refused('https://[fd12:3456:789a::1]/hook');
    refused('https://[fe80::1]/hook');
    refused('https://[febf::1]/hook');
    refused('https://[fec0::1]/hook');
    refused('https://[ff02::1]/hook');
    allowed('https://[fe00::1]/hook');            // outside fe80::/10
    allowed('https://[fbff::1]/hook');            // outside fc00::/7
  });

  it('documentation 2001:db8::/32 is not public', () => {
    refused('https://[2001:db8::1]/hook');
    allowed('https://[2001:4860:4860::8888]/hook');
  });

  it('parseIPv6 reads the compressed forms and rejects malformed ones', () => {
    expect(parseIPv6('::')).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(parseIPv6('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(parseIPv6('2001:db8:0:0:0:0:0:1')).toEqual([0x2001, 0xdb8, 0, 0, 0, 0, 0, 1]);
    expect(parseIPv6('fe80::1:2')).toEqual([0xfe80, 0, 0, 0, 0, 0, 1, 2]);
    expect(parseIPv6('::ffff:1.2.3.4')).toEqual([0, 0, 0, 0, 0, 0xffff, 0x0102, 0x0304]);
    expect(parseIPv6('1:2:3:4:5:6:7:8:9')).toBeNull();
    expect(parseIPv6('1::2::3')).toBeNull();
    expect(parseIPv6('1:2:3:4:5:6:7:8::')).toBeNull();
    expect(parseIPv6('g::1')).toBeNull();
    expect(parseIPv6('::1.2.3.999')).toBeNull();
  });
});

describe('local targets are allowed only when the caller says so (development and tests)', () => {
  it('with allowLocal, http and loopback pass; other schemes still do not', () => {
    expect(webhookTargetProblem('http://localhost:8787/hook', true)).toBeNull();
    expect(webhookTargetProblem('http://127.0.0.1:9/hook', true)).toBeNull();
    expect(webhookTargetProblem('https://10.0.0.5/hook', true)).toBeNull();
    expect(webhookTargetProblem('ftp://localhost/hook', true)).toBe(TARGET_REFUSED);
    expect(webhookTargetProblem('not a url', true)).toBe(TARGET_REFUSED);
  });

  it('without it, the same addresses are refused', () => {
    expect(webhookTargetProblem('http://localhost:8787/hook', false)).toBe(TARGET_REFUSED);
    expect(webhookTargetProblem('http://127.0.0.1:9/hook')).toBe(TARGET_REFUSED);
  });
});
