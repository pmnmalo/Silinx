// Silinx simulator - strings and formatting (#405: out of core/interp.js): a value as a string or an image, a
// time, $display's format, a string as a value.
import { CONTROLS } from './vhdl/characters.js';
import * as V from './values.js';
import {
  evalE, isStr
} from './interp.js';

// ---------------- strings / formatting ----------------
export function toStr(v, t) {
  if (isStr(v)) return v.str;
  if (t && t.char && !Array.isArray(v)) return v.x ? '?' : String.fromCharCode(Number(v.v));
  if (Array.isArray(v)) return '(' + v.map((e, k) => toStr(e, t?.fields ? t.fields[k].t : t?.elem)).join(', ') + ')';
  return imageOf(v, t);
}

const NAMES = new Map(CONTROLS.map(([n, code]) => [code, n]));
export function imageOf(v, t) {
  if (isStr(v)) return v.str;
  if (!t) return V.toDec(v);
  switch (t.kind) {
    case 'enum':
      if (t.char) return v.x ? "'?'" : NAMES.get(Number(v.v)) ?? `'${String.fromCharCode(Number(v.v))}'`;   // (LF's: lf, #12091)
      return v.x ? 'U' : (t.names[Number(v.v)] ?? V.toDec(v));
    case 'bool': return v.x ? 'X' : (v.v ? 'true' : 'false');
    case 'int': return V.toDec(v, true);
    case 'time': return v.x ? 'X' : formatTime(Number(V.toBig(v)));
    case 'real': { const x = V.toReal(v); return Number.isInteger(x) ? x.toFixed(1) : String(x); }
    case 'logic': return t.w === 1 && t.scalar ? `'${V.toLogic(v)}'` : V.toLogic(v);
    default: return V.toDec(v);
  }
}

export function formatTime(ps) {
  if (ps % 1e6 === 0 && ps !== 0) return `${ps / 1e6} us`;
  if (ps % 1000 === 0) return `${ps / 1000} ns`;
  return `${ps} ps`;
}

// Verilog $display-style formatting.
export function formatDisplay(args, ctx, defaultRadix = 'd') {
  let out = '';
  let i = 0;
  const nextVal = () => {
    const a = args[i++];
    return a ? { v: evalE(a, ctx), t: a.t } : { v: { str: '' } };
  };
  while (i < args.length) {
    const a = args[i];
    if (a.k === 'str' || (a.k === 'c' && isStr(a.val))) {
      i++;
      const fmt = a.k === 'str' ? a.value : a.val.str;
      for (let k = 0; k < fmt.length; k++) {
        const ch = fmt[k];
        if (ch !== '%') { out += ch; continue; }
        let j = k + 1, width = '', prec = '';
        const left = fmt[j] === '-';   // (%-10s: at the left of its width, #11208)
        if (left) j++;
        while (/[0-9]/.test(fmt[j] || '')) width += fmt[j++];
        if (fmt[j] === '.') { j++; while (/[0-9]/.test(fmt[j] || '')) prec += fmt[j++]; }
        const spec = (fmt[j] || '').toLowerCase();
        k = j;
        if (spec === '%') { out += '%'; continue; }
        if (spec === 'm') { out += ctx.scopeName || ''; continue; }
        // (a string literal under a conversion of a number: a vector, 8 bits a character, IEEE 1800-2017 5.9, #11143; its text under %s and %p)
        const arg = args[i], literal = (arg?.k === 'str' || (arg?.k === 'c' && isStr(arg.val))) && /^[bcdefghotx]$/.test(spec);
        const { v, t } = nextVal();
        out += literal ? fmtOne(strToVal(v.str), undefined, spec, width || (spec === 'd' ? String(Math.ceil(Math.max(8, v.str.length * 8) * Math.log10(2))) : ''), ctx, prec, left) : fmtOne(v, t, spec, width, ctx, prec, left);
      }
    } else {
      const { v, t } = nextVal();
      out += isReal(v, t) ? V.realText(V.toReal(v)) : fmtOne(v, t, defaultRadix, '', ctx);   // (a real: as %g, whatever the task's radix, #10558)
    }
  }
  return out;
}

// (a real's value, or one of its type that was never written: 0, with no `real`)
const isReal = (v, t) => v.real !== undefined || t?.kind === 'real';

// s in the width of its format, blanks or zeros before it (after its sign, -00007), or blanks after it (left, %-7d): #11208
function padded(s, width, left, zeros) {
  if (left) return s.padEnd(+width);
  if (!zeros) return s.padStart(+width);
  return s[0] === '-' ? `-${s.slice(1).padStart(+width - 1, '0')}` : s.padStart(+width, '0');
}

function fmtOne(v, t, spec, width, ctx, prec = '', left = false) {
  if (isStr(v)) return spec === 's' ? padded(v.str, width, left) : v.str;
  if (V.isObj(v)) return V.svText(v);   // (a class handle, #8804: its class and object's number, or null)
  if (Array.isArray(v) || v instanceof Map) return V.svText(v, t);   // (an assignment pattern, IEEE 1800-2017 21.2.1, #10563, #11118)
  let s;
  if ((spec === 'f' || spec === 'e' || spec === 'g') || (isReal(v, t) && (spec === 'p' || spec === 'd'))) {
    const x = V.toReal(v), p = prec === '' ? 6 : +prec;
    // (%d of a real: the nearest integer, a half away from 0, as Icarus rounds it; %p as %g, IEEE 1800-2017 21.2.1)
    // %e: C-style exponent with at least two digits (1.500000e+00)
    s = spec === 'e' ? V.realExp(x, p) : spec === 'g' || spec === 'p' ? V.realText(x, p) : spec === 'd' ? String(V.toBig(v)) : V.realFixed(x, p);
    return padded(s, width, left, /^0\d/.test(width));
  }
  const whole = width === '' || (left && width[0] !== '0');   // (with its leading zeros: %h, and %-7h, whose width has none before it)
  switch (spec) {
    case 'b': s = V.toBin(v); break;
    case 'h': case 'x': s = V.toHex(v).toLowerCase(); if (whole) s = s.padStart(Math.ceil(v.w / 4), '0'); break;
    case 'o': s = v.x ? 'x' : v.v.toString(8); if (whole) s = s.padStart(Math.ceil(v.w / 3), '0'); break;
    case 'c': s = v.x ? '?' : String.fromCharCode(Number(v.v & 255n)); break;
    case 's': { let b = v.v, str = ''; while (b > 0n) { str = String.fromCharCode(Number(b & 255n)) + str; b >>= 8n; } s = str; break; }
    case 't': return timeText(v, t, width, ctx, left);
    case 'd': default:
      s = t && t.kind === 'enum' ? imageOf(v, t) : V.toDec(v, v.s);
      if (width === '' && t && t.kind !== 'enum') return padded(s, Math.ceil(v.w * Math.log10(2)) + (v.s ? 1 : 0), left);
  }
  // %5d pads with blanks, %05d (a leading zero) with zeros, as Icarus and the commercial simulators do
  return padded(s, width, left, /^[bhxo]$/.test(spec) || (spec !== 's' && /^0\d/.test(width)));
}

// $timeformat(units, precision, suffix, minimum width) as %t writes a time by it, IEEE 1800-2017 20.4.3 (#11111); until it is
// called, and with no arguments: the design's smallest precision, no decimals, no suffix, 20 characters
const timeFormatOf = sim => sim?.timeFormat || { units: Math.round(Math.log10((sim?.design.precision ?? 1000) * 1e-12)), decimals: 0, suffix: '', width: 20 };

/** The system task $timeformat with the arguments args. */
export function setTimeFormat(args, ctx) {
  if (!ctx.sim) return;
  ctx.sim.timeFormat = null;
  if (!args.length) return;
  const of = timeFormatOf(ctx.sim), v = args.map(a => evalE(a, ctx)), num = (k, or) => (v[k] && !isStr(v[k]) && !v[k].x ? Number(V.toBig(v[k])) : or);
  ctx.sim.timeFormat = {
    units: Math.max(-15, Math.min(2, num(0, of.units))), decimals: Math.max(0, Math.min(17, num(1, 0))),
    suffix: v[2] ? (isStr(v[2]) ? v[2].str : vecText(v[2])) : '', width: Math.max(0, Math.min(1000, num(3, 20))),
  };
}

// a time, in the unit of the module that writes it, as %t (width: that of the format, '0' for none)
function timeText(v, t, width, ctx, left) {
  const f = timeFormatOf(ctx.sim), fs = Math.round((ctx.timeUnit || 1000) * 1000), pad = s => padded(s, width === '' ? f.width : width, left);
  if (v.x) return pad(V.toDec(v));
  const at = isReal(v, t) ? BigInt(Math.round(V.toReal(v) * fs)) : V.toBig(v) * BigInt(fs), unit = 10n ** BigInt(f.units + 15), one = 10n ** BigInt(f.decimals);
  const n = ((at < 0n ? -at : at) * one * 2n + unit) / (2n * unit);   // (the nearest, a half away from 0)
  return pad(`${at < 0n && n ? '-' : ''}${n / one}${f.decimals ? `.${String(n % one).padStart(f.decimals, '0')}` : ''}${f.suffix}`);
}

// Convert a Verilog string literal value to bits (8 bits per char) when used as a vector.
export function strToVal(str) {
  let v = 0n;
  for (const ch of str) v = (v << 8n) | BigInt(ch.charCodeAt(0) & 255);
  return V.mk(Math.max(8, str.length * 8), v);
}

// ---------------- SystemVerilog's string (#8782): its operations' values, { k: 'svs', op, args } (elab-call.js says what each
// does) ----------------
// a value's text: its bytes from the most significant, the zero bytes (and the unknown ones) dropped
export function vecText(v) {
  let s = '';
  for (let i = Math.ceil(v.w / 8) - 1; i >= 0; i--) {
    const b = Number((v.v >> BigInt(i * 8)) & 255n), x = (v.x >> BigInt(i * 8)) & 255n;
    if (b && !x) s += String.fromCharCode(b);
  }
  return s;
}
// a number from text in a base: its leading digits (and _), an optional sign first; 0 for none
function atoBase(s, base) {
  const m = new RegExp(`^\\s*([-+]?)([${'0123456789abcdef'.slice(0, base)}_]+)`, 'i').exec(s);
  if (!m) return 0n;
  const d = m[2].replace(/_/g, '');
  let n = 0n;
  for (const c of d.toLowerCase()) n = n * BigInt(base) + BigInt(parseInt(c, base));
  return m[1] === '-' ? -n : n;
}
const int32 = n => V.mk(32, BigInt.asUintN(32, n), 0n, true);
const numOf = v => (v.x ? 0n : v.real !== undefined ? BigInt(Math.trunc(v.real)) : V.toBig(v));

/** The value of node n ({ k: 'svs' }), its operands evaluated by ev. */
export function evalSvs(n, ev) {
  const val = ev;
  const text = x => { const v = val(x); return v.str ?? vecText(v); };
  // (a character's literal, "J", is a string here: its last byte)
  const int = x => { const v = val(x); return v.str !== undefined ? v.str.charCodeAt(v.str.length - 1) || 0 : v.x ? null : Number(numOf(v)); };
  switch (n.op) {
    case 'fromvec': return { str: text(n.args[0]) };
    case 'rep': { const k = int(n.args[0]); return { str: k > 0 ? text(n.args[1]).repeat(k) : '' }; }   // ({m{"-"}}, #8665)
    case 'cmp': {
      const a = text(n.args[0]), b = text(n.args[1]);
      const r = { '==': a === b, '!=': a !== b, '<': a < b, '<=': a <= b, '>': a > b, '>=': a >= b }[n.o];
      return V.fromBool(r);
    }
    case 'len': return V.fromInt(text(n.args[0]).length);
    case 'getc': {
      const s = text(n.args[0]), i = int(n.args[1]);
      return V.fromInt(i === null || i < 0 || i >= s.length ? 0 : s.charCodeAt(i), 8, false);
    }
    case 'putc': {
      const s = text(n.args[0]), i = int(n.args[1]), c = int(n.args[2]) & 255;
      return { str: i === null || i < 0 || i >= s.length || !c ? s : s.slice(0, i) + String.fromCharCode(c) + s.slice(i + 1) };
    }
    case 'toupper': return { str: text(n.args[0]).toUpperCase() };
    case 'tolower': return { str: text(n.args[0]).toLowerCase() };
    case 'compare': case 'icompare': {
      let a = text(n.args[0]), b = text(n.args[1]);
      if (n.op === 'icompare') { a = a.toLowerCase(); b = b.toLowerCase(); }
      return V.fromInt(a < b ? -1 : a > b ? 1 : 0);
    }
    case 'substr': {
      const s = text(n.args[0]), i = int(n.args[1]), j = int(n.args[2]);
      return { str: i === null || j === null || i < 0 || j < i || j >= s.length ? '' : s.slice(i, j + 1) };
    }
    case 'atoi': return int32(atoBase(text(n.args[0]), 10));
    case 'atohex': return int32(atoBase(text(n.args[0]), 16));
    case 'atooct': return int32(atoBase(text(n.args[0]), 8));
    case 'atobin': return int32(atoBase(text(n.args[0]), 2));
    case 'atoreal': { const m = /^\s*[-+]?(\d[\d_]*)?(\.\d[\d_]*)?([eE][-+]?\d+)?/.exec(text(n.args[0])); return V.real(Number(m[0].replace(/_/g, '')) || 0); }
    case 'itoa': case 'hextoa': case 'octtoa': case 'bintoa': {
      const v = val(n.args[1]);
      if (v.x) return { str: 'x' };
      const base = { itoa: 10, hextoa: 16, octtoa: 8, bintoa: 2 }[n.op];
      return { str: (n.args[1].t.s || v.real !== undefined ? numOf(v) : V.toBig(v)).toString(base) };
    }
    case 'realtoa': return { str: String(V.toReal(val(n.args[1]))) };
  }
  throw new Error(`svs: ${n.op}`);
}
