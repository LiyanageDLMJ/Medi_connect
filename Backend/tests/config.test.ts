import { loadConfig } from '../src/Config/env';

describe('DNS_SERVERS', () => {
  const withDns = (value: string) => loadConfig({ ...process.env, DNS_SERVERS: value });

  it('is optional', () => {
    expect(withDns('').dnsServers).toEqual([]);
  });

  it('reads a comma-separated list of IP addresses', () => {
    expect(withDns('1.1.1.1, 8.8.8.8').dnsServers).toEqual(['1.1.1.1', '8.8.8.8']);
  });

  it('refuses a value that is not an IP address', () => {
    expect(() => withDns('dns.example.com')).toThrow('DNS_SERVERS');
  });
});
