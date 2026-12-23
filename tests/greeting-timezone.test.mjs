import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  buildUserGreeting,
  getLocalTimezone,
  getTimePeriodForTimezone,
  periodForHour,
} from '../src/lib/greeting.js';

test('greeting boundaries: morning 5-12, afternoon 12-17, evening 17-22, night 22-5', () => {
  /** @type {Array<[number, string, string]>} */
  const cases = [
    [0, 'night', 'Good evening'],
    [4, 'night', 'Good evening'],
    [5, 'morning', 'Good morning'],
    [11, 'morning', 'Good morning'],
    [12, 'afternoon', 'Good afternoon'],
    [16, 'afternoon', 'Good afternoon'],
    [17, 'evening', 'Good evening'],
    [21, 'evening', 'Good evening'],
    [22, 'night', 'Good evening'],
    [23, 'night', 'Good evening'],
  ];
  for (const [hour, period, greeting] of cases) {
    assert.deepEqual(periodForHour(hour), { period, greeting }, `hour ${hour}`);
  }
});

test('same instant greets differently per user timezone', () => {
  // 2026-12-23T11:20:00Z — late morning in Lagos, early morning in Los Angeles,
  // evening in Tokyo. The greeting must follow the user's zone, not UTC/IP.
  const instant = new Date('2026-12-23T11:20:00Z');
  assert.equal(getTimePeriodForTimezone('Africa/Lagos', instant).greeting, 'Good afternoon'); // 12:20
  assert.equal(getTimePeriodForTimezone('Africa/Lagos', instant).hour, 12);
  assert.equal(getTimePeriodForTimezone('America/Los_Angeles', instant).greeting, 'Good evening'); // 03:20, night period
  assert.equal(getTimePeriodForTimezone('America/Los_Angeles', instant).period, 'night');
  assert.equal(getTimePeriodForTimezone('Asia/Tokyo', instant).greeting, 'Good evening'); // 20:20
  assert.equal(getTimePeriodForTimezone('Asia/Tokyo', instant).hour, 20);
  assert.equal(getTimePeriodForTimezone('UTC', instant).greeting, 'Good morning'); // 11:20
});

test('buildUserGreeting is synchronous and uses the device timezone', () => {
  const info = buildUserGreeting({ fullName: 'Ibrahim Musa', email: 'i@example.com' });
  assert.equal(typeof info.text, 'string');
  assert.match(info.text, /^Good (morning|afternoon|evening), Ibrahim$/);
  assert.equal(info.timezone, getLocalTimezone());
  assert.equal(info.source, 'browser');
  // Local clock hour, not UTC: period must agree with device-local hour.
  assert.equal(info.period, periodForHour(new Date().getHours()).period);
});

test('invalid timezone falls back to the local timezone, never UTC-by-default', () => {
  const instant = new Date('2026-12-23T11:20:00Z');
  const info = getTimePeriodForTimezone('Not/AZone', instant);
  assert.equal(info.timezone, getLocalTimezone());
});

test('no IP-geolocation lookup remains in the greeting path or CSP', () => {
  const greetingSrc = readFileSync(new URL('../src/lib/greeting.js', import.meta.url), 'utf8');
  assert.doesNotMatch(greetingSrc, /ipapi|ipwho|fetch\(/);
  const vercel = readFileSync(new URL('../vercel.json', import.meta.url), 'utf8');
  assert.doesNotMatch(vercel, /ipapi|ipwho/);
  for (const page of ['../src/pages/learner/DashboardPage.js', '../src/pages/admin/AdminOverviewPage.js']) {
    const src = readFileSync(new URL(page, import.meta.url), 'utf8');
    assert.match(src, /data-user-greeting/, `${page} marks greeting for live updates`);
    assert.match(src, /bindLiveGreeting/, `${page} keeps greeting fresh across boundaries`);
  }
});
