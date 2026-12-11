// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA board's VGA monitor as the MCP's try_it says it (#8051, docs/SYSTEMS.md, Emulation): what the monitor measured
// (core/vga.js vgaStatus), the colours of its last frame and the frame's checksum, and the frame as a PNG image (the
// exchange folder's, by try_it's vga_image).
//
//   vgaSummary({ fb, palette, status })   // { signal, summary, frames, warnings, colours, checksum }
//   vgaPng({ fb, palette })               // a Buffer: the 640 x 480 frame, RGB
import zlib from 'node:zlib';
import { vgaPixels } from '../core/vga.js';
import { VGA_W as W, VGA_H as H } from '../core/compiled-vga.js';

// CRC-32 (ISO-HDLC, PNG's), its table made once
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xFFFFFFFF; for (const b of buf) c = CRC[(c ^ b) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

/** What the monitor shows ({ fb, palette, status }: BoardReader's vga()): { signal: false } with no signal, else { signal,
 *  summary, frames, warnings (what is not 640x480 at 60 Hz), colours (in its frame), checksum (its pixels' CRC-32, 8
 *  hexadecimal digits) }. */
export function vgaSummary({ fb, palette, status }) {
  if (!status?.signal) return { signal: false };
  const px = vgaPixels(fb, palette);
  return { signal: true, summary: status.summary, frames: status.frames, warnings: status.warnings, colours: new Set(px).size,
    checksum: crc32(new Uint8Array(px.buffer, px.byteOffset, px.byteLength)).toString(16).padStart(8, '0') };
}

/** The frame as a PNG (8-bit RGB, 640 x 480): a Buffer. */
export function vgaPng({ fb, palette }) {
  const px = vgaPixels(fb, palette);
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const o = y * (1 + W * 3);   // (each row's filter byte 0: none)
    for (let x = 0; x < W; x++) { const v = px[y * W + x]; raw[o + 1 + x * 3] = v & 0xFF; raw[o + 2 + x * 3] = (v >>> 8) & 0xFF; raw[o + 3 + x * 3] = (v >>> 16) & 0xFF; }
  }
  const chunk = (type, data) => {
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;   // (8 bits, RGB; compression, filter, interlace 0)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
