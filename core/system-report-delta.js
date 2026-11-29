// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System run's reports one after another, what is new in each (#6247): the System's host (core/system-host.js) posts
// each slice's report (core/system-run.js systemReport with `since`, a state this module makes) with each UART link's
// bytes new since the last and each terminal's text added since, not the run's whole history again (each frame of the
// System Emulator decoded, cloned and sent every byte so far: a long run got slower and bigger); the page
// (web/js/system-remote.js) merges them into the report the views read, keeping the last bytes of each link and the
// last characters of each terminal (as a serial line keeps its last bytes, core/serial-line.js). Isomorphic module.

/** A wire's last bytes kept on the page, a terminal's last characters. */
export const KEPT_BYTES = 200, KEPT_CHARS = 20000;

/** The state of a run's reports one after another: give it to systemReport as `since` (one per run). */
export const reportState = () => ({ links: new Map(), terms: new Map() });

/** Each terminal's bytes received since the last report (`terminals`: a run's, id → its node, its `received`), from
 *  `st`: { id: { bytes, reset } } (reset: its bytes from its first again, the first report or its console cleared). */
export function termsSince(terminals, st) {
  const out = {};
  for (const [id, n] of terminals) {
    const r = n.received, s = st.terms.get(id);
    const on = s && r.length >= s.n && (s.n === 0 || r[s.n - 1] === s.ref);
    out[id] = { bytes: r.slice(on ? s.n : 0), reset: !on };
    st.terms.set(id, { n: r.length, ref: r.at(-1) });
  }
  return out;
}

const tail = (s, n) => (s.length > n ? s.slice(-n) : s);

/** The report `rep` (systemReport's with `since`) merged into `prev` (the last merged, or null): the report the views
 *  read, each wire's `bytes` its last `keep` (its frame under way last), `total` all it decoded; each terminal's text its
 *  last `chars`. */
export function mergeReport(prev, rep, { keep = KEPT_BYTES, chars = KEPT_CHARS } = {}) {
  const before = new Map((prev?.traffic || []).map(t => [t.wire, t]));
  const traffic = rep.traffic.map((t) => {
    if (t.kind !== 'uart') return t;
    const was = before.get(t.wire), done = tail([...(t.reset || !was ? [] : was.done), ...t.bytes], keep);
    const { tail: under, reset, ...rest } = t;
    return { ...rest, done, bytes: tail([...done, ...under], keep) };
  });
  const terminals = Object.fromEntries(Object.entries(rep.terminals).map(([id, x]) => [id, tail(`${x.reset ? '' : prev?.terminals?.[id] ?? ''}${x.text}`, chars)]));
  return { ...rep, traffic, terminals };
}
