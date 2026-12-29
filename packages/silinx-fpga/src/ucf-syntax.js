// Silinx toolchain - a UCF's statements with their places in the text, and what makes one unreadable (#10806), from ucf.js:
// checkUcf reports each such error; I/O Pin Planning edits no file that has one (core/pin-planning.js).

const STATEMENTS = /^(NET|INST|PIN|TIMESPEC|TIMEGRP|CONFIG|AREA_GROUP|DEFAULT|SYSTEM_JITTER|MODE|OFFSET|VOLTAGE|TEMPERATURE|ENABLE|DISABLE)\b/i;

/** Statements with their position in the original text: [{ text, start }] (comments blanked). */
export function statementsAt(text) {
  const src = String(text);
  let clean = '';
  let inStr = false, inCom = false;
  for (const ch of src) {
    if (ch === '\n') { inCom = false; inStr = false; clean += ch; continue; }
    if (inCom) { clean += ' '.repeat(ch.length); continue; }   // astral chars are 2 UTF-16 units
    if (ch === '"') inStr = !inStr;
    if (ch === '#' && !inStr) { inCom = true; clean += ' '; continue; }
    clean += ch;
  }
  const out = [];
  let start = -1, cur = '';
  inStr = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') inStr = !inStr;
    if (ch === ';' && !inStr) { if (cur.trim()) out.push({ text: cur, start, end: i, terminated: true }); cur = ''; start = -1; continue; }
    if (start < 0 && !/\s/.test(ch)) start = i;
    if (start >= 0) cur += ch;
  }
  if (cur.trim()) out.push({ text: cur, start, end: clean.length, terminated: false, unbalanced: inStr });
  return { list: out, clean };
}

// an attribute of one value (LOC = "B8") with more after it: the ';' missing before the next statement; { value, next } or null
const ONE_VALUE = /^(?:LOC|IOSTANDARD|DRIVE|SLEW|TNM_NET|TNM|CLOCK_DEDICATED_ROUTE)\s*=\s*("[^"]*"|[^\s"]+)\s+(\S+)/i;
export function runOn(part) {
  const m = ONE_VALUE.exec(part.replace(GROUP, (all, key, group) => key + ' '.repeat(group.length)));   // (the places kept)
  return m && !/^,/.test(m[2]) ? { value: m[1], next: m[2] } : null;
}
// (a TNM's or a TNM_NET's predefined group, its pattern in brackets too, before its name: TNM_NET = FFS "grp", TNM = RAMS(u1/*) "grp")
const GROUP = /^(TNM(?:_NET)?\s*=\s*)((?:FFS|RAMS|PADS|LATCHES|CPUS|HSIOS|MULTS|DSPS|BRAMS_PORT[AB])\b\s*(?:\([^)]*\))?\s*(?=["\w]))/i;

/** The syntax errors of one statement of statementsAt: [{ at (its offset in the text), message, stop (nothing more of it to check) }]. */
export function statementErrors(st) {
  const s = st.text.replace(/\s+/g, ' ').trim(), out = [];
  const add = (needle, message, stop = false) => out.push({ at: st.start + Math.max(0, needle ? st.text.toLowerCase().indexOf(needle.toLowerCase()) : 0), message, stop });
  if (st.unbalanced) { add('"', 'unterminated string (missing closing ")', true); return out; }
  if (!st.terminated) out.push({ at: st.start + st.text.trimEnd().length - 1, message: `missing ';' at the end of the constraint "${s.slice(0, 40)}${s.length > 40 ? '…' : ''}"`, stop: false });
  if (!STATEMENTS.test(s)) { add(null, `syntax error: '${s.split(' ')[0]}' is not a UCF statement (NET, INST, TIMESPEC, TIMEGRP, CONFIG…)`, true); return out; }
  const net = /^NET\s+("[^"]*"|\S+)\s*(.*)$/i.exec(s);
  if (!net) return out;
  const name = net[1].replace(/^"(.*)"$/, '$1');
  if (!net[2].trim()) { add(name, `NET "${name}" has no constraint`); return out; }
  if (/^PERIOD\s*=/i.test(net[2])) return out;
  for (const raw of net[2].split('|')) {
    const part = raw.trim(), more = runOn(part);
    if (more) add(more.value, `missing ';' after ${part.slice(0, part.indexOf(more.value) + more.value.length)} (before '${more.next}')`);
    else if (part && !/^[A-Za-z_]+\s*(?:=\s*.*)?$/.test(part)) add(part, `syntax error in "${part}" (expected ATTRIBUTE = value)`);
  }
  return out;
}

/** The text's first syntax error, 'line N: …' as the other formats' readers throw theirs, or null. */
export function ucfSyntaxError(text) {
  const src = String(text);
  for (const st of statementsAt(src).list) {
    const [e] = statementErrors(st);
    if (e) return `line ${src.slice(0, e.at).split('\n').length}: ${e.message}`;
  }
  return null;
}

/** The error of a pin whose name is not of the package's form (a Xilinx package's: a UCF's and an XDC's), or null. */
export function xilinxPinError(pin, pkg) {
  const qfp = /^(vq|tq|pq|vqg|tqg|pqg)(\d+)$/i.exec(pkg || ''), p = String(pin).toUpperCase();
  if (qfp) return /^P\d{1,3}$/.test(p) && +p.slice(1) >= 1 && +p.slice(1) <= +qfp[2] ? null : `'${pin}' is not a pin of the ${pkg} package (P1…P${qfp[2]})`;
  if (/^(cp|cs|csg|ft|ftg|fg|fgg|bg|bf|ff|cpg|clg)/i.test(pkg || '') && !/^[A-Z]{1,2}\d{1,2}$/.test(p)) return `'${pin}' is not a pin name of the ${pkg} package (BGA pins look like A1, B12, AA3)`;
  return null;
}
