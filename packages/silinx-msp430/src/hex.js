// silinx-msp430 - a program's image (#6648): Intel HEX (msp430-gcc's objcopy -O ihex, its records: data, end of file,
// extended segment and linear addresses) and TI-TXT (TI's tools' and msp430-elf-objcopy -O ti-txt's: "@ADDR" lines,
// then hexadecimal bytes, "q" at the end). Each gives its bytes by address, a Map.

/** An Intel HEX's bytes: a Map address -> byte. Throws on a malformed record (its line said). */
export function parseHex(text) {
  const bytes = new Map();
  let base = 0, ended = false, line = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    line++;
    const s = raw.trim();
    if (!s) continue;
    if (ended) throw new Error(`line ${line}: a record after the end of file`);
    if (s[0] !== ':' || s.length < 11 || s.length % 2 === 0 || !/^:[0-9A-Fa-f]+$/.test(s)) throw new Error(`line ${line}: not an Intel HEX record`);
    const rec = [];
    for (let i = 1; i < s.length; i += 2) rec.push(parseInt(s.slice(i, i + 2), 16));
    const [len, ah, al, type] = rec;
    if (rec.length !== len + 5) throw new Error(`line ${line}: its length is ${len}, its data ${rec.length - 5} bytes`);
    if (rec.reduce((a, b) => a + b, 0) & 0xff) throw new Error(`line ${line}: a wrong checksum`);
    const data = rec.slice(4, 4 + len);
    switch (type) {
      case 0: for (let i = 0; i < len; i++) bytes.set(base + ((ah << 8) | al) + i, data[i]); break;
      case 1: ended = true; break;
      case 2: base = ((data[0] << 8) | data[1]) << 4; break;
      case 4: base = ((data[0] << 8) | data[1]) * 0x10000; break;
      case 3: case 5: break;   // (a start address: the MSP430 starts at its reset vector's)
      default: throw new Error(`line ${line}: an unknown record type ${type}`);
    }
  }
  if (!ended) throw new Error('no end of file record');
  return bytes;
}

/** A TI-TXT's bytes: a Map address -> byte. Throws on a malformed line. */
export function parseTiTxt(text) {
  const bytes = new Map();
  let addr = null, ended = false, line = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    line++;
    const s = raw.trim();
    if (!s) continue;
    if (ended) throw new Error(`line ${line}: text after the q that ends it`);
    if (/^q$/i.test(s)) { ended = true; continue; }
    if (s[0] === '@') {
      if (!/^@[0-9A-Fa-f]+$/.test(s)) throw new Error(`line ${line}: not an address, ${s}`);
      addr = parseInt(s.slice(1), 16);
      continue;
    }
    if (addr === null) throw new Error(`line ${line}: bytes before an address`);
    for (const b of s.split(/\s+/)) {
      if (!/^[0-9A-Fa-f]{2}$/.test(b)) throw new Error(`line ${line}: not a byte, ${b}`);
      bytes.set(addr++, parseInt(b, 16));
    }
  }
  if (!ended) throw new Error('no q at the end');
  return bytes;
}

/** A program's image in either format, by its text: TI-TXT when it starts with @, else Intel HEX. */
export const parseImage = (text) => (String(text).trimStart().startsWith('@') ? parseTiTxt(text) : parseHex(text));

/** Bytes (a Map, or [[address, byte], …]) as TI-TXT, 16 bytes a line, a new @ at each gap. */
export function writeTiTxt(bytes) {
  const list = [...bytes].sort((a, b) => a[0] - b[0]);
  const out = [];
  let next = null, row = [];
  const flush = () => { if (row.length) out.push(row.join(' ')); row = []; };
  for (const [a, b] of list) {
    if (a !== next) { flush(); out.push(`@${a.toString(16).toUpperCase().padStart(4, '0')}`); }
    row.push(b.toString(16).toUpperCase().padStart(2, '0'));
    if (row.length === 16) flush();
    next = a + 1;
  }
  flush();
  out.push('q');
  return `${out.join('\n')}\n`;
}
