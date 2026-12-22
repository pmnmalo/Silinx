// silinx-pic24 - the Intel HEX records (data, end of file, extended segment and linear addresses) and their checksums,
// as bytes by their addresses: what they hold is each family's (hex.js's the PIC24's, pic16/hex.js's the mid-range's).

/** The HEX text's bytes: a Map of byte address -> byte. Throws on a malformed record. */
export function hexBytes(text) {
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
      case 3: case 5: break;   // (a start address: a PIC starts at 0)
      default: throw new Error(`line ${line}: an unknown record type ${type}`);
    }
  }
  if (!ended) throw new Error('no end-of-file record');
  return bytes;
}
