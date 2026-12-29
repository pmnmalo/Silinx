// Silinx - an HDL block's text where an output port of its schematic is read inside (#11588): VHDL-93 cannot read the port,
// so the text drives (or reads) the port's copy, q_int, wherever it names the port. The text keeps its lines.
import { lex } from './vhdl/lexer.js';

// (a name after one of these is declared there: a name of the text's own)
const DECLARES = new Set(['signal', 'variable', 'constant', 'file', 'alias', 'type', 'subtype', 'function', 'procedure', 'component', 'attribute', 'for']);
// (what a statement starts after)
const STARTS = new Set([';', ':', '=>', 'begin', 'then', 'else', 'loop', 'generate', 'select']);
// (an attribute that is no value of its signal)
const BOUNDS = new Set(['length', 'range', 'reverse_range', 'left', 'right', 'low', 'high', 'ascending']);

/**
 * Where a VHDL text of statements names `name`: [{ at, len, use }], `use` 'write' (a target, an instance's output), 'read'
 * or null (its length: neither); null when the text has a `name` of its own, or its tokens cannot be read.
 * `dirOf(unit, port, k)`: the direction of an instanced unit's port, by name or by position, undefined when it is not known.
 */
export function namesIn(text, name, dirOf = () => undefined) {
  const { tokens, errors } = lex(text);
  if (errors?.length) return null;
  const T = tokens.filter(t => t.type !== 'eof'), key = name.toLowerCase(), v = i => String(T[i]?.value ?? '').toLowerCase();
  const close = i => { let d = 0; for (; i < T.length; i++) { if (v(i) === '(') d++; else if (v(i) === ')' && --d === 0) return i; } return T.length; };
  // (the name of a formal that ends at i: q, q(3 downto 0))
  const formalOf = i => {
    if (v(i) !== ')') return i;
    for (let d = 0; i >= 0; i--) if (v(i) === ')') d++; else if (v(i) === '(' && --d === 0) return i - 1;
    return i;
  };
  const out = [], open = [];   // (open: the parentheses around: a port map's unit, which of its associations, its formal)
  let unit = null;
  for (let i = 0; i < T.length; i++) {
    const at = open.at(-1);
    if (v(i) === ';') unit = null;
    // (an instance: u : entity work.x (arch) port map, u : component x port map, u : x port map)
    if (v(i) === ':' && T[i + 1]) { let j = i + 1; if (['entity', 'component'].includes(v(j))) j++; while (v(j + 1) === '.') j += 2; unit = v(j); }
    if (v(i) === '(') { const isMap = v(i - 1) === 'map' && v(i - 2) === 'port'; open.push({ map: isMap ? unit : null, isMap, k: 0, formal: null }); }
    else if (v(i) === ')') open.pop();
    else if (v(i) === ',' && at) { at.k++; at.formal = null; } else if (v(i) === '=>' && at?.isMap) at.formal = v(formalOf(i - 1));
    if (T[i].type !== 'id' || v(i) !== key || v(i - 1) === '.' || v(i - 1) === "'") continue;
    if (DECLARES.has(v(i - 1)) || v(i + 1) === ':') return null;
    // (a list declares it too: signal a, q : …)
    let end = i + 1;
    while (v(end) === '(' || v(end) === '.') end = v(end) === '(' ? close(end) + 1 : end + 2;
    // (a formal of an instance's map, a parameter's name)
    if (v(end) === '=>' && at) continue;
    if (v(i + 1) === ',' || v(i - 1) === ',') { let j = i; while (v(j - 1) === ',') j -= 2; if (DECLARES.has(v(j - 1))) return null; }
    let use = 'read';
    if (v(end) === "'" && BOUNDS.has(v(end + 1))) use = null;
    else if (v(end) === '<=' && (i === 0 || STARTS.has(v(i - 1))) && !open.length) use = 'write';
    else if (at?.isMap && (v(i - 1) === '=>' || v(i - 1) === ',' || v(i - 1) === '(') && (v(end) === ',' || v(end) === ')')) use = ['in', 'inout'].includes(dirOf(at.map, at.formal, at.k)) ? 'read' : 'write';
    out.push({ at: T[i].at, len: T[i].raw.length, use });
  }
  return out;
}

/** The text with `name` written `to` where `uses` (namesIn's) are. */
export const renamed = (text, uses, to) => [...uses].reverse().reduce((s, u) => s.slice(0, u.at) + to + s.slice(u.at + u.len), text);
