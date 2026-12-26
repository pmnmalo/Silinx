// Test helper (#9542): the messages the sources make when a tool is missing or cannot be used, read from the code (no
// copied list): the `reason` of every status ({ available, reason }) and the errors and job lines that speak of a tool not
// found. Each message with its ternaries' branches taken apart and its other ${…} filled with a sample.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AVR_GCC_NAME } from '../core/avr-gcc-pin.js';
import { XC16_OPEN_NAME } from '../core/xc16-pin.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// (the constants the sources import: a tool's name)
const NAMES = { AVR_GCC_NAME, XC16_OPEN_NAME };
const DIRS = ['server', 'core', 'web/js', 'packages/silinx-fpga/src'];

// the end of the string, template or bracket that starts at src[i]; i itself when none does
function skip(src, i) {
  const c = src[i];
  if (c === "'" || c === '"') { for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++; return i + 1; }
  if (c === '`') {
    for (i++; i < src.length && src[i] !== '`'; i++) { if (src[i] === '\\') i++; else if (src[i] === '$' && src[i + 1] === '{') i = close(src, i + 1) - 1; }
    return i + 1;
  }
  return '([{'.includes(c) ? close(src, i) : i;
}
// after the bracket that closes the one at src[i]
function close(src, i) {
  for (i++; i < src.length && !')]}'.includes(src[i]);) { const n = skip(src, i); i = n > i ? n : i + 1; }
  return i + 1;
}
// the first depth-0 position from i where `stop(src, i)` holds
function until(src, i, stop) {
  while (i < src.length && !stop(src, i)) { const n = skip(src, i); i = n > i ? n : i + 1; }
  return i;
}
/** The expression that starts at src[i]: up to its comma, its semicolon or the bracket that closes it. */
export const expression = (src, i) => src.slice(i, until(src, i, (s, k) => ',;)]}'.includes(s[k]))).trim();

const isTernary = (s, k) => s[k] === '?' && s[k + 1] !== '.' && s[k + 1] !== '?' && s[k - 1] !== '?';
const unescaped = s => s.replace(/\\(.)/g, (m, c) => (c === 'n' ? '\n' : c));

/** The texts the expression `e` gives: [text] for each choice of its ternaries; `sample(expr)` fills what is no text
 *  (null: the expression is no text of its own). */
export function textsOf(e, sample, consts = new Map()) {
  e = e.trim();
  const q = until(e, 0, isTernary);
  if (q < e.length) {
    const colon = until(e, q + 1, (s, k) => s[k] === ':');
    return [...textsOf(e.slice(q + 1, colon), sample, consts), ...textsOf(e.slice(colon + 1), sample, consts)];
  }
  if (consts.has(e)) return textsOf(consts.get(e), sample, new Map([...consts].filter(([k]) => k !== e)));
  const end = /^['"`]/.test(e) ? skip(e, 0) : 0, rest = e.slice(end).trim();
  if (!end || (rest && !rest.startsWith('.replace('))) return [sample(e)].filter(x => x !== null);
  if (e[0] !== '`') return [unescaped(e.slice(1, end - 1))];
  let out = [''];
  for (let i = 1, from = 1; i < end; i++) {
    if (e[i] === '\\') { i++; continue; }
    const hole = e[i] === '$' && e[i + 1] === '{';
    if (!hole && i !== end - 1) continue;
    const text = unescaped(e.slice(from, i));
    out = out.map(o => o + text);
    if (!hole) break;
    const to = close(e, i + 1), fills = textsOf(e.slice(i + 2, to - 1), sample, consts);
    out = out.flatMap(o => fills.map(f => o + f));
    i = to - 1; from = to;
  }
  return rest ? out.map(o => o.replace('  ', ' ')) : out;   // (the only .replace after a text: a missing version's two spaces)
}

/** An error or a job's line that says a tool is missing. */
export const TOOL_MISSING = /\bnot installed\b|\bis not in this installation\b|\bcommand not found\b|\bnot found (?:on (?:PATH|this computer)|locally|with a local)|\bnot found: install\b|\bwas not found on this computer|\b(?:needs|through|uses) [\w-]+(?: [\w-]+){0,4},? on (?:the local server|this computer)|\bnot available \(\S+ mode\)|\bis not available in mode\b/;

/** What the callers of server/vendor-run.js say of their tool: for each, its `tool.id`, `tool.name`, `tool.vendorName` as constants, so
 *  that the messages written once there are read as each tool gives them (#11032). */
function vendorTools() {
  return fs.readdirSync(path.join(ROOT, 'server')).filter(f => f.endsWith('.js')).sort()
    .flatMap(f => [...fs.readFileSync(path.join(ROOT, 'server', f), 'utf8').matchAll(/\brunVendorFlow\(job, \{\s*id: ('[^']+'), name: ('[^']+'), vendorName: ('[^']+')/g)])
    .map(([, id, name, vendorName]) => new Map([['tool.id', id], ['tool.name', name], ['tool.vendorName', vendorName]]));
}

/** Every such message of the sources: [{ file, line, texts, reason }] (`reason`: a status's; else an error's or a line's). */
export function toolMessages(sample) {
  const out = [];
  for (const dir of DIRS) for (const f of fs.readdirSync(path.join(ROOT, dir)).filter(x => x.endsWith('.js') && !/^(mcp|i18n)/.test(x)).sort()) {
    const src = fs.readFileSync(path.join(ROOT, dir, f), 'utf8'), file = `${dir}/${f}`;
    if (!/reason|Error\(|job\.log\(/.test(src)) continue;
    const consts = new Map();
    // (its constants that are a text, a choice of two among them)
    for (const m of src.matchAll(/\bconst (\w+) = (?=['`]|[^\n]*\? ')/g)) {
      const e = expression(src, m.index + m[0].length);
      if (/^['`]/.test(e) || textsOf(e, () => null).length === 2) consts.set(m[1], e);
    }
    for (const [name, text] of Object.entries(NAMES)) if (new RegExp(`^import .*\\b${name}\\b`, 'm').test(src)) consts.set(name, JSON.stringify(text));
    const tools = file === 'server/vendor-run.js' ? vendorTools() : [new Map()];
    const add = (m, reason) => {
      const at = m.index + m[0].length, texts = tools.flatMap(own => textsOf(expression(src, at), sample, new Map([...consts, ...own]))).filter(t => /[a-z]{3}/i.test(t) && / /.test(t.trim()));
      const line = src.slice(0, m.index).split('\n').length;
      if (/^\s*(?:\/\/|\*)/.test(src.split('\n')[line - 1])) return;
      if (texts.length && (reason || texts.some(t => TOOL_MISSING.test(t)))) out.push({ file, line, texts, reason });
    };
    // (a status's reason: its object has `available` too, or the function it is of gives only { reason } to one)
    for (const m of src.matchAll(/\breason(?::| =) (?!=)/g)) {
      const from = src.lastIndexOf('\n', src.lastIndexOf('\n', m.index) - 1) + 1, line = src.slice(from, src.indexOf('\n', m.index));   // (and the one before)
      if (/\bavailable\b/.test(src) && /\bavailable: |\bout\.reason = |\{ (?:part, device: \w+, )?reason: /.test(line)) add(m, true);
    }
    for (const m of src.matchAll(/\bnew (?:\w+\.)*(?:Error\(|(?:Http|Git)Error\((?:\d+, )?)|\bjob\.log\(|\breturn (?=[`'][^`']*needs )|\bbad\(/g)) add(m, false);
  }
  return out;
}
