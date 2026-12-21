// A Lattice Nexus .bit read whole before a board is programmed with it (#9212, core/nexus-bitstream.js): a good file's IDCODE and
// frames, one of each part; a file cut anywhere, a bit changed anywhere past its header, bytes after its end, another device's
// or a compressed one: refused, saying where. The CRCs of test/fixtures/open-bitstreams.js nexusBit are computed a bit at a
// time, the check's by a table; prjoxide's own files are read in test/nexus.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNexusBit } from '../core/nexus-bitstream.js';
import { nexusBit, ecp5Bit } from './fixtures/open-bitstreams.js';

const why = b => { try { checkNexusBit(b); return null; } catch (e) { return e.message; } };

test('a good file: its IDCODE, its frames; the LIFCL-17\'s shorter frames; without a block RAM', () => {
  assert.deepEqual(checkNexusBit(nexusBit()), { idcode: 0x110f1043, frames: 6, size: nexusBit().length });
  assert.deepEqual(checkNexusBit(new Uint8Array(nexusBit({ idcode: 0x310f1043, frames: 300, bus: false }))).frames, 300);
  assert.equal(checkNexusBit(nexusBit({ idcode: 0x010f0043, frameBytes: 44 })).idcode, 0x010f0043);
  assert.equal(checkNexusBit(nexusBit({ idcode: 0x010f1043 })).idcode, 0x010f1043);   // (an engineering sample's: refused by its IDCODE, checkOpenBitstream)
});

test('cut anywhere: refused as cut short', () => {
  const b = nexusBit();
  // (its last 4 dummies are not the configuration)
  for (let n = 10; n < b.length - 4; n++) assert.equal(why(b.subarray(0, n)), `the bitstream is cut short (${n} bytes): generate it again`, `${n} bytes`);
});

test('a bit changed anywhere in the configuration: refused', () => {
  const b = nexusBit(), end = b.length - 8, from = b.indexOf(0xe2);
  for (let k = from; k < end; k++) {
    if (b[k] === 0xff && b[k - 1] === 0xff) continue;   // (a dummy between commands: any other byte there is a command, below)
    const c = Buffer.from(b);
    c[k] ^= 1 << (k & 7);
    assert.notEqual(why(c), null, `byte ${k}`);
  }
  const frame = b.indexOf(0x82) + 4 + 88 * 2 + 10, c = Buffer.from(b);
  c[frame] ^= 0x10;
  assert.equal(why(c), `the bitstream is damaged (the CRC of frame 2 at byte ${b.indexOf(0x82) + 4 + 88 * 2}): generate it again`);
});

test('not one, another device\'s, compressed, no frames, bytes after its end', () => {
  assert.equal(why(Buffer.alloc(100)), 'not a Nexus bitstream (no Lattice preamble FF FF BD B3)');
  assert.equal(why(Buffer.alloc(0)), 'not a Nexus bitstream (no Lattice preamble FF FF BD B3)');
  assert.equal(why(ecp5Bit()), 'its IDCODE 0x41113043 is no Nexus device\'s Silinx programs');
  const b = nexusBit(), at = b.indexOf(0x82), c = Buffer.from(b);
  c[at] = 0xb8;
  assert.equal(why(c), 'its frames are compressed: Silinx cannot check them, so it does not program them');
  assert.match(why(nexusBit({ frames: 0 })), /^the bitstream is damaged \(no configuration before its end at byte \d+\): generate it again$/);
  assert.equal(why(Buffer.concat([b, Buffer.from([1])])), `the bitstream is damaged (bytes after its end at byte ${b.length}): generate it again`);
});

test('its refusals, and several boards\', in Portuguese', async () => {
  const { lateDictionaries, LOCALES } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const t = x => { for (const [re, to] of LOCALES.pt.patterns) if (re.test(x)) return x.replace(re, to); return null; };
  const { severalFoundRefusal } = await import('../core/bench-program.js');
  const ids = [{ vendor: '0403', product: '6010' }], dev = serial => ({ vendor: '0403', product: '6010', serial });
  assert.equal(severalFoundRefusal('openFPGALoader', ids, [dev('A1'), { vendor: '1443', product: '0007', serial: 'D' }]), null);
  assert.equal(severalFoundRefusal('openFPGALoader', [], [dev('A1'), dev('A2')]), null);
  const two = severalFoundRefusal('openFPGALoader', ids, [dev('A1'), dev('A2')]);
  assert.equal(two, "2 devices of the board's USB kind are connected (USB 0403:6010, serial A1; USB 0403:6010, serial A2) and openFPGALoader would program the first one it finds: connect only the board to program");
  assert.equal(t(two), 'estão ligados 2 dispositivos USB do tipo do da placa (USB 0403:6010, serial A1; USB 0403:6010, serial A2) e o openFPGALoader programaria o primeiro que encontrasse: ligue só a placa a programar');
  assert.equal(t('build/top.bit: the bitstream is cut short (400 bytes): generate it again'), 'build/top.bit: o bitstream está cortado (400 bytes): gere-o de novo');
  assert.equal(t('the bitstream is damaged (the CRC of frame 2 at byte 90): generate it again'), 'o bitstream está danificado (byte 90: o CRC da trama 2): gere-o de novo');
});
