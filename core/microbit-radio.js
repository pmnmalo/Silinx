// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The micro:bits' radio (#6646's phase 3): the air the micro:bit nodes of one run share (core/system-kinds.js makes one
// a run, its context's). A node posts each packet its program sends, at its time; every other node on the same channel,
// group, address and data rate, its radio on, takes it once its time reaches the packet's arrival: its time sent and its
// airtime (its bytes at the data rate, and the packet's preamble, address and CRC), after the sender's packet before it.
// A node that reaches that time in a later window takes it then, at its own time (the scheduler's windows:
// deterministic). Its RSSI is the sender's power (dBm) less 45, the same for every receiver: no distance is modelled.
//
//   const air = new RadioAir();
//   air.post({ from: 'mb1', t, bytes, cfg });            // cfg: { channel, group, address, rate, power }
//   air.take('mb2', t, cfg) -> [{ t (its arrival), bytes, rssi, from }]
//
// Isomorphic ES module, no DOM, no imports.

// its power settings in dBm (MicroPython's power_dbm_table; its configuration by default, drv_radio.h's, is its
// module's, core/microbit-python-io.js: channel 7, group 0, power 6, 1 Mbit/s)
const RADIO_DBM = [-30, -20, -16, -12, -8, -4, 0, 4];

// a packet's time in the air (ps): its preamble, address, length and CRC (8 bytes) and its bytes, at 1 or 2 Mbit/s
const airtime = (n, rate) => ((n + 8) * 8 * 1e12) / (rate === 1 ? 2e6 : 1e6);
const same = (a, b) => a.channel === b.channel && a.group === b.group && a.address === b.address && a.rate === b.rate;

export class RadioAir {
  constructor() {
    this.packets = [];       // ({ from, t: its arrival, bytes, cfg })
    this.seen = new Map();   // (a node's next packet to look at)
    this.busy = new Map();   // (a sender's radio busy until: its packets one after the other)
  }

  /** A packet sent by `from` at `t` (ps) with its radio's configuration `cfg`. */
  post({ from, t, bytes, cfg }) {
    const end = Math.max(t, this.busy.get(from) ?? 0) + airtime(bytes.length, cfg.rate);
    this.busy.set(from, end);
    this.packets.push({ from, sent: t, t: end, bytes: [...bytes], cfg: { ...cfg } });
  }

  /** The packets node `id` (its radio's configuration `cfg`, or null: off) receives up to `t`, in their order. */
  take(id, t, cfg) {
    const out = [];
    let i = this.seen.get(id) ?? 0;
    for (; i < this.packets.length && this.packets[i].t <= t; i++) {
      const p = this.packets[i];
      if (p.from !== id && cfg && same(p.cfg, cfg)) out.push({ t: p.t, bytes: p.bytes, rssi: RADIO_DBM[p.cfg.power] - 45, from: p.from });
    }
    this.seen.set(id, i);
    return out;
  }

}
