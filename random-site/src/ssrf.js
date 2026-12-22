'use strict';

const dns = require('node:dns').promises;
const net = require('node:net');

function ipv4ToInt(ip) {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

function inCidr4(ip, cidr) {
  const [range, bitsStr] = cidr.split('/');
  const bits = Number(bitsStr);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(range) & mask);
}

function isBenchmarkingIpv4(ip) {
  return inCidr4(ip, '198.18.0.0/15');
}

function isPrivateIpv4(ip) {
  return (
    inCidr4(ip, '0.0.0.0/8') ||
    inCidr4(ip, '10.0.0.0/8') ||
    inCidr4(ip, '100.64.0.0/10') ||
    inCidr4(ip, '127.0.0.0/8') ||
    inCidr4(ip, '169.254.0.0/16') ||
    inCidr4(ip, '172.16.0.0/12') ||
    inCidr4(ip, '192.0.0.0/24') ||
    inCidr4(ip, '192.168.0.0/16') ||
    inCidr4(ip, '224.0.0.0/4') ||
    inCidr4(ip, '240.0.0.0/4') ||
    (process.env.NODE_ENV === 'production' && isBenchmarkingIpv4(ip))
  );
}

function isPrivateIpv6(ip) {
  const value = ip.toLowerCase();
  if (value === '::1' || value === '::') return true;
  if (value.startsWith('fc') || value.startsWith('fd')) return true;
  if (value.startsWith('fe80:')) return true;
  if (value.startsWith('ff')) return true;
  if (value.startsWith('::ffff:')) {
    const mapped = value.slice(7);
    if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
  }
  return false;
}

function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

async function assertPublicHostname(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) throw new Error('missing-host');
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('private-ip');
    return [host];
  }
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records.length) throw new Error('dns-empty');
  for (const record of records) {
    if (isPrivateIp(record.address)) throw new Error('private-ip');
  }
  return records.map((record) => record.address);
}

module.exports = {
  assertPublicHostname,
  isPrivateIp,
  isBenchmarkingIpv4,
};
