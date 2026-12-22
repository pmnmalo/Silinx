// Silinx toolchain - Apicula's chip database of a Gowin device from YoWASP's package (#2303): @yowasp/nextpnr-himbaechel-gowin
// ships Apicula's wheel (its Python, its .msgpack.xz databases) in its resources, a tar in parts (gen/<name>-resources.<n>.tar);
// the wheel is a zip. Silinx reads the one database it needs from there (it ships none of Apicula's data: chipdb.js).
// readPart(i) -> the bytes of part i, or null past the last. Isomorphic; inflate: the zip's deflate (DecompressionStream).

const td = new TextDecoder();

// the parts as one byte sequence, read by offset (they are not joined: about 180 MB)
function joined(parts) {
  const starts = [];
  let total = 0;
  for (const p of parts) { starts.push(total); total += p.length; }
  const slice = (at, n) => {
    const out = new Uint8Array(n);
    let i = starts.findLastIndex(s => s <= at), o = 0;
    while (o < n && i < parts.length) {
      const p = parts[i], from = at + o - starts[i], k = Math.min(n - o, p.length - from);
      out.set(p.subarray(from, from + k), o); o += k; i++;
    }
    return out;
  };
  return { total, slice };
}

// a tar's file whose name matches `re`, { name, bytes } or null: a generator, each { at, n } it yields answered with those bytes
// (null past the end), always further on in the tar than the ones before
function* tarSearch(re) {
  let long = null;
  for (let at = 0; ;) {
    const h = yield { at, n: 512 };
    if (!h || h[0] === 0) return null;
    const field = (o, n) => td.decode(h.subarray(o, o + n)).replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12).trim() || '0', 8), type = String.fromCharCode(h[156]);
    const body = at + 512;
    if (type === 'L' || type === 'x') {
      const s = td.decode(yield { at: body, n: size });
      long = type === 'L' ? s.replace(/\0.*$/s, '') : (/(?:^|\n)\d+ path=([^\n]*)\n/.exec(s)?.[1] ?? long);
    } else {
      const prefix = field(345, 155), name = long ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
      long = null;
      if ((type === '0' || type === '\0') && re.test(name)) return { name, bytes: yield { at: body, n: size } };
    }
    at = body + Math.ceil(size / 512) * 512;
  }
}

/** The bytes of the file of a tar (in parts) whose name matches `re`: { name, bytes } or null. */
export function tarFind(parts, re) {
  const t = joined(parts), search = tarSearch(re);
  let r = search.next();
  while (!r.done) r = search.next(r.value.at + r.value.n <= t.total ? t.slice(r.value.at, r.value.n) : null);
  return r.value;
}

/** The same on parts read one after another, readPart(i) -> bytes or null: one held at a time (about 50 MB each), none read past the file's. */
async function tarFindIn(readPart, re) {
  let i = 0, start = 0, part = await readPart(0);
  if (!part) throw new Error('no resources in nextpnr-himbaechel-gowin\'s package');
  const read = async ({ at, n }) => {
    const out = new Uint8Array(n);
    for (let o = 0; o < n;) {
      while (part && at + o >= start + part.byteLength) { start += part.byteLength; part = null; part = await readPart(++i); }
      if (!part) return null;
      const from = at + o - start, k = Math.min(n - o, part.byteLength - from);
      out.set(part instanceof Uint8Array ? part.subarray(from, from + k) : new Uint8Array(part, from, k), o); o += k;
    }
    return out;
  };
  const search = tarSearch(re);
  let r = search.next();
  while (!r.done) r = search.next(await read(r.value));
  return r.value;
}

async function inflateRaw(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** An entry of a zip by its name: its bytes (stored or deflated), or null. */
export async function zipEntry(zip, name) {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let e = zip.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054B50) e--;
  if (e < 0) throw new Error('not a zip');
  let p = dv.getUint32(e + 16, true);
  const n = dv.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true);
    if (td.decode(zip.subarray(p + 46, p + 46 + nlen)) === name) {
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const data = zip.subarray(start, start + csize);
      if (method === 0) return data.slice();
      if (method === 8) return inflateRaw(data);
      throw new Error(`zip: method ${method}`);
    }
    p += 46 + nlen + xlen + clen;
  }
  return null;
}

/** nextpnr's chip database of a family ('GW2A-18C') from the package's resource parts: its chipdb-<family>.bin's bytes (#6847). */
export async function nextpnrChipdb(readPart, family) {
  const db = await tarFindIn(readPart, new RegExp(`(^|/)himbaechel/gowin/chipdb-${family}\\.bin$`));
  if (!db) throw new Error(`no chip database of the ${family} in nextpnr-himbaechel-gowin's package`);
  return db.bytes;
}

/** Apicula's database of a device ('GW1N-9C') from the package's resource parts: its .msgpack.xz bytes. */
export async function apyculaDatabase(readPart, device) {
  const wheel = await tarFindIn(readPart, /(^|\/)python\/apycula-[^/]*\.whl$/);
  if (!wheel) throw new Error('no Apicula wheel in nextpnr-himbaechel-gowin\'s package');
  const db = await zipEntry(wheel.bytes, `apycula/${device}.msgpack.xz`);
  if (!db) throw new Error(`no chip database of the ${device} in ${wheel.name.split('/').pop()}`);
  return db;
}
