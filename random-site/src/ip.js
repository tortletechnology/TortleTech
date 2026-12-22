'use strict';

function normalizeIp(value) {
  if (!value) return '';
  let ip = String(value).trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') return '127.0.0.1';
  return ip;
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    const first = String(forwarded).split(',')[0];
    const ip = normalizeIp(first);
    if (ip) return ip;
  }
  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    const ip = normalizeIp(realIp);
    if (ip) return ip;
  }
  return normalizeIp(req.socket && req.socket.remoteAddress) || 'unknown';
}

module.exports = { clientIp, normalizeIp };
