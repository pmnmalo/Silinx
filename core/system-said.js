// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System run's console lines said once each (#6248): the run's report rebuilds its errors and warnings every time (the
// nodes', then each link's, in the order of the System), so a line new to the console is not always at the list's end; a
// view keeps how many times it said each text, and says what the report has more of. The System Emulator's and
// Simulate System's views (web/js/system-emu-view.js, system-sim-view.js). Isomorphic module (browser + Node).

/** The lines of `list` ([tag, text, level]) not said yet, `said` (a Map: a line's tag and text, the times it was said)
 *  updated: a text the report has twice is said twice, a text it had before not again, wherever it is now. */
export function unsaid(list, said) {
  const here = new Map(), out = [];
  for (const line of list) {
    const key = `${line[0]}\n${line[1]}`, n = (here.get(key) ?? 0) + 1;
    here.set(key, n);
    if (n > (said.get(key) ?? 0)) { said.set(key, n); out.push(line); }
  }
  return out;
}
