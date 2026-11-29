// The skins' calendar (#6347, core/skin-calendar.js): Easter Sunday against the published table and against Gauss's
// algorithm (a different method, as an independent reference), the windows' ends, the new year, the shortest window
// winning, and the windows refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { easterSunday, inWindow, windowLength, windowProblem, skinOnDate, EASTER_SPAN } from '../core/skin-calendar.js';

// Western Easter Sunday, 2000–2040, and the extremes of the Gregorian cycle (22 March, 25 April): the published table
const EASTER = {
  2000: [4, 23], 2001: [4, 15], 2002: [3, 31], 2003: [4, 20], 2004: [4, 11], 2005: [3, 27], 2006: [4, 16], 2007: [4, 8],
  2008: [3, 23], 2009: [4, 12], 2010: [4, 4], 2011: [4, 24], 2012: [4, 8], 2013: [3, 31], 2014: [4, 20], 2015: [4, 5],
  2016: [3, 27], 2017: [4, 16], 2018: [4, 1], 2019: [4, 21], 2020: [4, 12], 2021: [4, 4], 2022: [4, 17], 2023: [4, 9],
  2024: [3, 31], 2025: [4, 20], 2026: [4, 5], 2027: [3, 28], 2028: [4, 16], 2029: [4, 1], 2030: [4, 21], 2031: [4, 13],
  2032: [3, 28], 2033: [4, 17], 2034: [4, 9], 2035: [3, 25], 2036: [4, 13], 2037: [4, 5], 2038: [4, 25], 2039: [4, 10],
  2040: [4, 1], 1818: [3, 22], 1943: [4, 25], 2285: [3, 22],
};
// Gauss's Easter algorithm, with its two exceptions (a different computation from the module's)
function gauss(y) {
  const a = y % 19, b = y % 4, c = y % 7, k = Math.floor(y / 100), p = Math.floor((13 + 8 * k) / 25), q = Math.floor(k / 4);
  const M = (15 - p + k - q) % 30, N = (4 + k - q) % 7, d = (19 * a + M) % 30, e = (2 * b + 4 * c + 6 * d + N) % 7;
  let day = 22 + d + e;
  if (d === 29 && e === 6) day = 50;
  if (d === 28 && e === 6 && (11 * M + 11) % 30 < 19) day = 49;
  return day > 31 ? [4, day - 31] : [3, day];
}
const D = (y, m, d) => new Date(y, m - 1, d, 12);

test('#6347 Easter Sunday: the published table', () => {
  for (const [y, md] of Object.entries(EASTER)) assert.deepEqual(easterSunday(Number(y)), md, `Easter ${y}`);
});

test('#6347 Easter Sunday: Gauss\'s algorithm agrees from 1583 to 2400, always a Sunday from 22 March to 25 April', () => {
  for (let y = 1583; y <= 2400; y++) {
    const [m, d] = easterSunday(y);
    assert.deepEqual([m, d], gauss(y), `Easter ${y}`);
    assert.equal(new Date(Date.UTC(y, m - 1, d)).getUTCDay(), 0, `Easter ${y} is a Sunday`);
    assert.ok(m * 100 + d >= 322 && m * 100 + d <= 425, `Easter ${y} in its range`);
  }
});

test('#6347 a fixed window: both ends in, the days around out', () => {
  const dec = { from: '12-01', to: '12-30' };
  assert.equal(inWindow(dec, D(2026, 11, 30)), false);
  assert.equal(inWindow(dec, D(2026, 12, 1)), true);
  assert.equal(inWindow(dec, D(2026, 12, 30)), true);
  assert.equal(inWindow(dec, D(2026, 12, 31)), false);
  assert.equal(windowLength(dec), 30);
  const one = { from: '03-14', to: '03-14' };
  assert.equal(inWindow(one, D(2027, 3, 14)), true);
  assert.equal(inWindow(one, D(2027, 3, 15)), false);
  assert.equal(windowLength(one), 1);
});

test('#6347 a window across the new year', () => {
  const ny = { from: '12-31', to: '01-02' };
  assert.deepEqual([D(2026, 12, 30), D(2026, 12, 31), D(2027, 1, 1), D(2027, 1, 2), D(2027, 1, 3)].map(d => inWindow(ny, d)), [false, true, true, true, false]);
  assert.equal(windowLength(ny), 3);
  assert.equal(windowLength({ from: '01-01', to: '12-31' }), 366);
  assert.equal(windowLength({ from: '02-29', to: '02-28' }), 366);
});

test('#6347 a window from Easter: Carnival (−50 … −46) and Easter (−3 … +1), 2027 and 2028', () => {
  const carnival = { easter: [-50, -46] }, easter = { easter: [-3, 1] };
  // 2027: Easter on 28 March, Carnival Saturday 6 February to Ash Wednesday 10 February
  assert.deepEqual([D(2027, 2, 5), D(2027, 2, 6), D(2027, 2, 9), D(2027, 2, 10), D(2027, 2, 11)].map(d => inWindow(carnival, d)), [false, true, true, true, false]);
  assert.deepEqual([D(2027, 3, 24), D(2027, 3, 25), D(2027, 3, 28), D(2027, 3, 29), D(2027, 3, 30)].map(d => inWindow(easter, d)), [false, true, true, true, false]);
  // 2028: Easter on 16 April (a leap year: Carnival 26 February to 1 March)
  assert.deepEqual([D(2028, 2, 25), D(2028, 2, 26), D(2028, 2, 29), D(2028, 3, 1), D(2028, 3, 2)].map(d => inWindow(carnival, d)), [false, true, true, true, false]);
  assert.equal(inWindow(easter, D(2028, 4, 17)), true);
  assert.equal(windowLength(carnival), 5);
  // a window that reaches into the year before Easter's (Easter −70 of an early Easter: 2008's on 23 March)
  assert.equal(inWindow({ easter: [-EASTER_SPAN, -EASTER_SPAN] }, D(2008, 1, 13)), true);
});

test('#6347 the day is the viewer\'s own: a date late at night or early in the morning', () => {
  const dec = { from: '12-01', to: '12-30' };
  assert.equal(inWindow(dec, new Date(2026, 11, 1, 0, 0, 1)), true);
  assert.equal(inWindow(dec, new Date(2026, 10, 30, 23, 59, 59)), false);
});

test('#6347 the shortest window wins; the first listed on a tie; none when no window holds the date', () => {
  const winter = { id: 'winter', dates: [{ from: '12-01', to: '12-31' }] };
  const ny = { id: 'new-year', dates: [{ from: '12-31', to: '01-02' }] };
  const other = { id: 'other', dates: [{ from: '12-29', to: '12-31' }] };
  assert.equal(skinOnDate([winter, ny], D(2026, 12, 30)).id, 'winter');
  assert.equal(skinOnDate([winter, ny], D(2026, 12, 31)).id, 'new-year');
  assert.equal(skinOnDate([ny, winter], D(2026, 12, 31)).id, 'new-year');
  assert.equal(skinOnDate([winter, ny, other], D(2026, 12, 31)).id, 'new-year');
  assert.equal(skinOnDate([winter, other, ny], D(2026, 12, 31)).id, 'other');
  assert.equal(skinOnDate([winter, ny], D(2027, 1, 3)), null);
  assert.equal(skinOnDate([{ id: 'x' }], D(2027, 1, 3)), null);
  assert.equal(skinOnDate([], D(2027, 1, 3)), null);
});

test('#6347 the windows refused, each with its reason', () => {
  assert.equal(windowProblem({ from: '12-01', to: '12-30' }), '');
  assert.equal(windowProblem({ from: '02-29', to: '03-01' }), '');
  assert.equal(windowProblem({ easter: [-3, 1] }), '');
  const days = 'is not a day of the year as MM-DD';
  assert.equal(windowProblem({ from: '02-30', to: '03-01' }), `"from" ${days}`);
  assert.equal(windowProblem({ from: '12-01', to: '13-01' }), `"to" ${days}`);
  assert.equal(windowProblem({ from: '1-1', to: '01-02' }), `"from" ${days}`);
  assert.equal(windowProblem({ from: 1201, to: '12-30' }), `"from" ${days}`);
  assert.equal(windowProblem({ from: '12-01' }), 'a date window has "from" and "to", or "easter" alone');
  assert.equal(windowProblem({ from: '12-01', to: '12-30', easter: [0, 0] }), 'a date window has "from" and "to", or "easter" alone');
  const easter = `"easter" is [first, last]: whole days from Easter Sunday, first ≤ last, at most ${EASTER_SPAN} on either side`;
  for (const e of [[1, -1], [0], [0, 0.5], [-71, 0], [0, 71], '0,1', [0, '1']]) assert.equal(windowProblem({ easter: e }), easter, JSON.stringify(e));
  for (const w of [null, 'x', [], 3]) assert.match(windowProblem(w), /^a date window is an object/);
});
