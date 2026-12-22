// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ESP32-C3's program as the image its ROM loads from the flash's start (#9232, phase 3), in the format Espressif
// documents (ESP-IDF's "App Image Format"); the fields' order and sizes read in ESP-IDF v5.5's esp_app_format.h (Copyright
// 2015-2024 Espressif Systems (Shanghai) CO LTD, Apache-2.0), nothing copied; none of esptool's code either:
//   - 24 bytes: 0xE9, the segments' count (16 at most), the flash's mode, its speed and size, the entry, the flash's pins
//     as the chip's own, the chip (5: the ESP32-C3), its revisions (any), no SHA-256 at the end;
//   - each segment: its address, its length (a multiple of 4, zeros after its bytes), its bytes;
//   - zeros, then the checksum as the last byte of a multiple of 16: 0xEF and the segments' bytes, by exclusive or.
// Isomorphic ES module, no DOM, no imports.

const MAGIC = 0xe9, CHECKSUM = 0xef, MAX_SEGMENTS = 16, CHIP_ESP32C3 = 5;
const DIO = 2, SPEED_40MHZ = 0, SIZE_4MB = 2;   // (DIO at 40 MHz: the cautious choice, the program being read once)
const NO_WP_PIN = 0xee;

/** The image of `segments` ([{ address, bytes }], in the SRAM) begun at `entry`: its bytes, for the flash's address 0. */
export function writeEspImage(segments, entry) {
  if (!segments.length || segments.length > MAX_SEGMENTS) throw new Error(`an image of ${segments.length} segments: from 1 to ${MAX_SEGMENTS}`);
  const parts = segments.map((s) => ({ ...s, size: Math.ceil(s.bytes.length / 4) * 4 }));
  const odd = parts.find((s) => s.address % 4);
  if (odd) throw new Error(`a segment at 0x${odd.address.toString(16).toUpperCase()}, not a multiple of 4`);
  const end = parts.reduce((n, s) => n + 8 + s.size, 24);
  const out = new Uint8Array(Math.ceil((end + 1) / 16) * 16), view = new DataView(out.buffer);
  out.set([MAGIC, parts.length, DIO, (SIZE_4MB << 4) | SPEED_40MHZ]);
  view.setUint32(4, entry, true);
  out[8] = NO_WP_PIN;
  view.setUint16(12, CHIP_ESP32C3, true);
  view.setUint16(17, 0xffff, true);   // (the last revision it runs on: any)
  let at = 24, sum = CHECKSUM;
  for (const s of parts) {
    view.setUint32(at, s.address, true);
    view.setUint32(at + 4, s.size, true);
    out.set(s.bytes, at + 8);
    for (const b of s.bytes) sum ^= b;
    at += 8 + s.size;
  }
  out[out.length - 1] = sum;
  return out;
}
