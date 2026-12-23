// Your devices: the name shown for each phone or computer
import { describe, it, expect } from 'vitest';
import { deviceName, deviceOf } from '../server/src/lib/devices.js';

const KIT = 'AppleWebKit/537.36 (KHTML, like Gecko)';
describe('device names', () => {
  it.each([
    [`Mozilla/5.0 (Linux; Android 10; K) ${KIT} Chrome/130.0.0.0 Mobile Safari/537.36`, 'Chrome on Android'],
    [`Mozilla/5.0 (Linux; Android 13; SM-A135F) ${KIT} SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36`, 'Samsung Internet on Android'],
    ['Opera/9.80 (Android; Opera Mini/36.2.2254/119.132; U; en) Presto/2.12.423 Version/12.16', 'Opera Mini on Android'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', 'Safari on iPhone'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1', 'Chrome on iPhone'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148', 'iPhone'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${KIT} Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0`, 'Edge on Windows'],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${KIT} Chrome/130.0.0.0 Safari/537.36 OPR/115.0`, 'Opera on Windows'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:130.0) Gecko/20100101 Firefox/130.0', 'Firefox on Mac'],
    ['', 'Unknown device'],
    ['curl/8.0', 'Unknown device'],
  ])('%s', (ua, name) => expect(deviceName(ua)).toBe(name));
});

it('reads the browser id from its cookie, never the id itself', () => {
  const id = 'a'.repeat(32);
  expect(deviceOf({ headers: { cookie: 'agx_sid=x; agx_dev=' + id } })).toMatch(/^[0-9a-f]{64}$/);
  expect(deviceOf({ headers: { cookie: 'agx_dev=short' } })).toBe(null);
  expect(deviceOf({ headers: {} })).toBe(null);
});
