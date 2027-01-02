// What a written combinational block (synth-stmts.js) does for one of its variables: the statements its value depends on, the
// others left out (#11928). The block a kept value is written in (synth-latch.js) had them all, and Yosys said the warnings of what the
// value does not need twice, once for each block. In the text the calls are in their place and a return, an exit and a next are
// flags, so what a statement does is what it assigns, under the conditions around it.
//
//   sliceOf(text, name) -> the text; as it is when it has a line of another form, or calls a function, which may read any signal
const NAMES = /(?<![\w$'\\.])(?:\\\S+|[A-Za-z_][\w$]*)/g, CALL = /(?<![\w$'\\.])(?:\\\S+|(?!(?:if|for|case|casez|casex)\b)[A-Za-z_][\w$]*)\s*\(/;
const names = x => [...x.matchAll(NAMES)].map(m => m[0]);

/** The text after the parenthesis that opens at x[0], and what it holds; null when it does not close. */
function paren(x) {
  let depth = 0;
  for (let i = 0; i < x.length; i++) {
    if (x[i] === '(') depth++;
    else if (x[i] === ')' && --depth === 0) return { in: x.slice(1, i), rest: x.slice(i + 1).trim() };
  }
  return null;
}

/** An assignment { to, reads } of the text x (without its ;), or null. An index is read, a part's name assigned. */
function assignment(x) {
  const m = /^((?:\\\S+ |[A-Za-z_][\w$]*)\s*(?:\[[^=]*\])?|\{[^=]*\})\s*<?=(?!=)\s*(.+)$/s.exec(x);
  if (!m) return null;
  const all = names(m[1]);
  return m[1][0] === '{' ? { to: all, reads: [...all, ...names(m[2])] } : { to: all.slice(0, 1), reads: [...all.slice(1), ...names(m[2])] };
}

/** A line on its own: an assignment, under an if or an else in the line too; null for another. */
function single(line) {
  let x = line.replace(/^else\s+/, '');
  const reads = [];
  while (/^if \(/.test(x)) { const p = paren(x.slice(3)); if (!p) return null; reads.push(...names(p.in)); x = p.rest.replace(/^else\s+/, ''); }
  const a = /;$/.test(x) && !x.slice(0, -1).includes(';') ? assignment(x.slice(0, -1)) : null;
  return a && { to: a.to, reads: [...reads, ...a.reads] };
}

/** What a line that opens a block reads and assigns (a for's variable), or null. */
function opening(line) {
  const x = line.replace(/\s*begin$/, '').replace(/^end else\s*/, '').trim();
  if (x === '') return { to: [], reads: [] };
  const p = /^(?:if|for|(?:unique |priority )?case[zx]?) \(/.test(x) ? paren(x.slice(x.indexOf('('))) : null;
  if (p && p.rest === '') {
    if (!x.startsWith('for')) return { to: [], reads: names(p.in) };
    const parts = p.in.split(';'), init = assignment(parts[0].trim()), step = parts.length === 3 ? assignment(parts[2].trim()) : null;
    return init && step ? { to: [...init.to, ...step.to], reads: [...init.reads, ...names(parts[1]), ...step.reads] } : null;
  }
  return /^[^;=]+:$/.test(x) ? { to: [], reads: names(x) } : null;   // (a case's choices)
}

/** The lines from `at` to the end of their block: nodes { lines, to, reads } and { open, arms, close }; null for a line of no known form. */
function blockOf(lines, state) {
  const out = [];
  for (; state.at < lines.length; state.at++) {
    const line = lines[state.at], x = line.trim();
    if (x === '' || x.startsWith('//')) { out.push({ lines: [line], to: null }); continue; }
    if (/^end\b|^endcase$/.test(x)) return out;
    const isCase = /^(?:unique |priority )?case[zx]? \(/.test(x);
    if (isCase || /\bbegin$/.test(x)) {
      const node = { arms: [], close: null, isCase };
      for (let head = line; ;) {
        const h = opening(head.trim());
        if (!h) return null;
        state.at++;
        const body = blockOf(lines, state);
        if (!body || state.at >= lines.length) return null;
        node.arms.push({ head, ...h, body });
        head = lines[state.at];
        if (isCase ? head.trim() === 'endcase' : head.trim() === 'end') { node.close = head; break; }
        if (isCase || !/^end else\b.*\bbegin$/.test(head.trim())) return null;
      }
      out.push(node);
      continue;
    }
    const s = /^[^;=]+: ?;$/.test(x) ? { to: [], reads: [], choice: true } : single(x), last = out.at(-1);
    if (!s) return null;
    if (/^else\b/.test(x)) {
      if (!last?.lines || !last.to) return null;
      last.lines.push(line); last.to.push(...s.to); last.reads.push(...s.reads);
    } else out.push({ lines: [line], ...s });
  }
  return out;
}

export function sliceOf(text, name) {
  const lines = text.split('\n'), state = { at: 0 };
  if (CALL.test(text)) return text;
  const tree = blockOf(lines, state);
  if (!tree || state.at < lines.length) return text;
  const needed = new Set([name.trim()]), kept = new Set();
  let grown = true;
  const need = xs => { for (const x of xs) if (!needed.has(x)) { needed.add(x); grown = true; } };
  const visit = nodes => {
    let any = false;
    for (const n of nodes) {
      if (n.arms) {
        const inside = n.arms.map(a => visit(a.body));
        if (!inside.includes(true) && !n.arms.some(a => a.to.some(x => needed.has(x)))) continue;
        for (const a of n.arms) need(a.reads);
        if (n.isCase) for (const c of n.arms[0].body) if (c.arms && !kept.has(c)) { kept.add(c); need(c.arms[0].reads); }   // (each choice: one left out would be a later one's, casez)
      } else if (n.to?.some(x => needed.has(x))) need(n.reads);
      else continue;
      kept.add(n); any = true;
    }
    return any;
  };
  while (grown) { grown = false; visit(tree); }
  const write = nodes => nodes.flatMap(n => (n.arms ? (kept.has(n) ? [...n.arms.flatMap(a => [a.head, ...write(a.body)]), n.close] : []) : kept.has(n) || !n.to || n.choice ? n.lines : []));
  return write(tree).join('\n');
}
