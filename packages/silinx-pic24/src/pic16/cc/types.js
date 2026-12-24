// silinx-pic24/pic16-cc - C's integer types on a PIC16 (#10325) and its rules for them: char unsigned, short and int 16 bits,
// long 32 (in constants alone for now), __bit and _Bool a bit; the promotions, the usual conversions, a value cut to a type.

const type = (name, size, signed, more = {}) => ({ name, size, signed, ...more });
export const VOID = type('void', 0, false);
const BOOL = type('_Bool', 1, false, { bool: true });
export const BIT = type('__bit', 1, false, { bit: true });
const I8 = type('signed char', 1, true);
export const U8 = type('unsigned char', 1, false);
export const I16 = type('int', 2, true), U16 = type('unsigned int', 2, false);
const I32 = type('long', 4, true), U32 = type('unsigned long', 4, false);

export const STDINT = { int8_t: I8, uint8_t: U8, int16_t: I16, uint16_t: U16, int32_t: I32, uint32_t: U32 };

/** The type a list of specifiers names (['unsigned', 'int']), or null. */
export function typeOf(words) {
  const n = (w) => words.filter((x) => x === w).length, known = ['void', 'char', 'short', 'int', 'long', 'signed', 'unsigned', '_Bool', '__bit'];
  if (!words.length || words.some((w) => !known.includes(w)) || known.some((w) => n(w) > 1) || (n('signed') && n('unsigned'))) return null;
  const signed = n('signed'), unsigned = n('unsigned'), rest = words.filter((w) => w !== 'signed' && w !== 'unsigned').sort().join(' ');
  const pick = (i, u) => (unsigned ? u : i);
  switch (rest) {
    case 'void': return signed || unsigned ? null : VOID;
    case '_Bool': return signed || unsigned ? null : BOOL;
    case '__bit': return signed ? null : BIT;
    case 'char': return signed ? I8 : U8;   // (plain char is unsigned)
    case '': case 'int': case 'short': case 'int short': return pick(I16, U16);
    case 'long': case 'int long': return pick(I32, U32);
    default: return null;
  }
}

export const promoted = (t) => (t.size < 2 ? I16 : t);
/** The type two operands are brought to. */
export function common(a, b) {
  const x = promoted(a), y = promoted(b);
  if (x.size !== y.size) return x.size > y.size ? x : y;
  return x.signed ? y : x;
}

/** A value (a BigInt) as a type holds it, a Number. */
export function fit(v, t) {
  if (t.bool) return v === 0n ? 0 : 1;
  if (t.bit) return Number(v & 1n);
  if (t.field) return Number(BigInt.asUintN(t.field, v));
  return Number(t.signed ? BigInt.asIntN(t.size * 8, v) : BigInt.asUintN(t.size * 8, v));
}

/** An integer constant's type: the first that holds it (a decimal one's are signed unless it says u). */
export function constantType({ v, base10, unsigned, long }) {
  const fits = (t) => v <= (t.signed ? 2 ** (t.size * 8 - 1) - 1 : 2 ** (t.size * 8) - 1);
  const list = [I16, U16, I32, U32].filter((t) => (!long || t.size === 4) && (unsigned ? !t.signed : t.signed || !base10));
  return list.find(fits) ?? null;
}
