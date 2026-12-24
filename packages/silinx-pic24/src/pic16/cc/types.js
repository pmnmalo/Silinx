// silinx-pic24/pic16-cc - C's integer types on a PIC16 (#10325) and its rules for them: char unsigned, short and int 16 bits,
// long 32, __bit and _Bool a bit; pointers of 16 bits, arrays, structs and unions; the promotions, the usual conversions, a value cut to a type.

const type = (name, size, signed, more = {}) => ({ name, size, signed, ...more });
export const VOID = type('void', 0, false);
const BOOL = type('_Bool', 1, false, { bool: true }), BOOL_FIELD = type('_Bool', 1, false, { bool: true, field: 1 });
export const BIT = type('__bit', 1, false, { bit: true });
const I8 = type('signed char', 1, true);
export const U8 = type('unsigned char', 1, false);
export const I16 = type('int', 2, true), U16 = type('unsigned int', 2, false);
const I32 = type('long', 4, true), U32 = type('unsigned long', 4, false);

export const SIZE_T = U16;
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

// ---- the types made of others, each made once: the same type is the same object
const pointers = new WeakMap(), arrays = new WeakMap();
const once = (map, of, key, make) => { if (!map.has(of)) map.set(of, new Map()); const m = map.get(of); if (!m.has(key)) m.set(key, make()); return m.get(key); };
/** A pointer to `to`; quals: { const, volatile }, of what it points to. To a const, it may point to the program memory. */
export function pointerTo(to, quals = {}) {
  const c = Boolean(quals.const), v = Boolean(quals.volatile);
  return once(pointers, to, `${c}${v}`, () => type(`a pointer to ${c ? 'const ' : ''}${v ? 'volatile ' : ''}${to.name}`, 2, false, { pointer: true, to, const: c, volatile: v }));
}
/** `count` of `of`; count null: said later, by its values or by another declaration. */
export const arrayOf = (of, count) => once(arrays, of, count, () => type(`an array of ${of.name}`, count === null ? 0 : of.size * count, false, { array: true, of, count }));
/** A struct or a union, its members given later (members: a Map of name → { type, off, const, volatile, and a bit-field's pos and width in its byte }). */
export const structType = (word, tag) => type(`${word} ${tag}`, 0, false, { struct: true, union: word === 'union', members: null });
export const isNumber = (t) => t !== VOID && !t.pointer && !t.array && !t.struct;
/** An enum's type: a byte when its values fit in one, signed when one of them is negative (the C guide's 11.10). */
export const enumType = (values) => (values.some((v) => v < 0) ? (values.every((v) => v >= -128 && v <= 127) ? I8 : I16) : values.every((v) => v <= 255) ? U8 : I16);

export const promoted = (t) => (t.size < 2 ? I16 : t);
/** A register's bit or field's own type, and a bit-field's (of: what it is declared as): it holds as many bits as it has. */
export const bitType = (width, of = null) => (of?.bool ? BOOL_FIELD : width === 1 ? BIT : type(`a field of ${width} bits`, 1, false, { field: width }));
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
