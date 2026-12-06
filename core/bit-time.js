// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// When a bitstream was made, as the Design Summary's Programming File, Configure Target Device and the MCP's bitstream_info
// say it (#7538). The Silinx toolchain writes a fixed date into the .bit's header (packages/silinx-fpga's writeBit and
// writeBit6: its bitstreams the same byte for byte from one run to the next, compared with ISE's); for it the file's own
// time is said, as ISE's header would have it. An ISE bitstream's header, its real date, as it is. Isomorphic module.

/** The date and time the Silinx toolchain's bitstream writers put in a .bit's header. */
export const FIXED_BIT_TIME = { date: '2026/01/01', time: '00:00:00' };

const two = (n) => String(n).padStart(2, '0');

/** When the bitstream of `header` ({ date, time }: its .bit header's) was made: { date: 'YYYY/MM/DD', time: 'HH:MM:SS' },
 *  the header's, or, the Silinx toolchain's fixed one, `madeAt`'s (the file's time, an ISO string or a Date) in local time,
 *  as bitgen writes it; the header's when `madeAt` is none or not a time. */
export function bitMadeTime(header, madeAt) {
  const own = { date: header?.date ?? '', time: header?.time ?? '' };
  const d = madeAt == null ? null : new Date(madeAt);
  if (own.date !== FIXED_BIT_TIME.date || own.time !== FIXED_BIT_TIME.time || !d || Number.isNaN(d.getTime())) return own;
  return { date: `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}` };
}
