// The skins' calendar (#6347): when a skin is on by itself (View ▸ Skin ▸ Automatic). A skin's dates are windows of
// days, a fixed one ({ from: 'MM-DD', to: 'MM-DD' }, across the new year when `to` is before `from`) or one counted
// from Easter Sunday ({ easter: [first, last] }, in days: Carnival −50 … −46, Easter −3 … +1). The day is the
// viewer's own (a Date's local year, month and day). No Node or DOM API.

const MMDD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** The longest window counted from Easter, in days on either side (Carnival's −50 is the furthest Silinx uses). */
export const EASTER_SPAN = 70;

/** Easter Sunday of a Gregorian year, as [month (1–12), day]: the anonymous Gregorian algorithm (Meeus, Jones,
 *  Butcher). */
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

/** A day's number (days since 1970-01-01, by the calendar alone: no time zone or summer time in it). */
const dayNumber = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000);

/** Why a window is not one, or '' for a good one. */
export function windowProblem(w) {
  if (!w || typeof w !== 'object' || Array.isArray(w)) return 'a date window is an object: { "from": "MM-DD", "to": "MM-DD" } or { "easter": [first, last] }';
  const keys = Object.keys(w).sort().join(',');
  if (keys === 'from,to') {
    for (const k of ['from', 'to']) {
      const v = w[k], m = typeof v === 'string' && MMDD.exec(v);
      if (!m || Number(m[2]) > DAYS_IN[Number(m[1]) - 1]) return `"${k}" is not a day of the year as MM-DD`;
    }
    return '';
  }
  if (keys === 'easter') {
    const e = w.easter;
    if (!Array.isArray(e) || e.length !== 2 || !e.every(n => Number.isInteger(n) && Math.abs(n) <= EASTER_SPAN) || e[0] > e[1]) {
      return `"easter" is [first, last]: whole days from Easter Sunday, first ≤ last, at most ${EASTER_SPAN} on either side`;
    }
    return '';
  }
  return 'a date window has "from" and "to", or "easter" alone';
}

/** Whether a date is inside a window (both ends included). */
export function inWindow(w, date) {
  const y = date.getFullYear(), today = dayNumber(y, date.getMonth() + 1, date.getDate());
  if (w.easter) {
    // this year's Easter, or a neighbour year's when the window reaches across the new year
    return [y - 1, y, y + 1].some(ey => {
      const [m, d] = easterSunday(ey), e = dayNumber(ey, m, d);
      return today >= e + w.easter[0] && today <= e + w.easter[1];
    });
  }
  const [fm, fd] = w.from.split('-').map(Number), [tm, td] = w.to.split('-').map(Number);
  const md = (date.getMonth() + 1) * 100 + date.getDate(), from = fm * 100 + fd, to = tm * 100 + td;
  return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

/** A window's length in days (a 29 February counted as a day of every year). */
export function windowLength(w) {
  if (w.easter) return w.easter[1] - w.easter[0] + 1;
  const n = s => { const [m, d] = s.split('-').map(Number); return DAYS_IN.slice(0, m - 1).reduce((a, b) => a + b, 0) + d; };
  const from = n(w.from), to = n(w.to);
  return from <= to ? to - from + 1 : 366 - from + to + 1;
}

/** The skin that is on by itself on a date: of the skins ({ id, dates }) with a window holding the date, the one whose
 *  window is the shortest (New Year's three days inside December's), the first listed on a tie; null for none. */
export function skinOnDate(skins, date) {
  let best = null, bestLen = Infinity;
  for (const s of skins) {
    for (const w of s.dates || []) {
      if (!inWindow(w, date)) continue;
      const len = windowLength(w);
      if (len < bestLen) { best = s; bestLen = len; }
    }
  }
  return best;
}
