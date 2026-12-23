// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The monostables (#9237, docs/CIRCUITS.md): an edge starts a pulse whose length its resistor and capacitor set, by its
// data sheet's formula. Each chip is a core written once in VHDL (core/circuit-model-ics.js), the logic alone: what starts
// a pulse, what ends it, whether one more trigger prolongs it. The time is kept outside it, by the engine's clock
// and by a process of the circuit's HDL (both core/circuit-pulse.js), through three ports that are
// no pins of the chip: go<k> toggles as pulse k starts, or starts again; done<k> at 1 ends it; hold<k> at 1, a new trigger
// is ignored. Isomorphic module.
import { ic, coreVhdl, M14, M16, BAR } from './circuit-model-ics.js';

const K = 1e3, M = 1e6, NF = 1e-9, UF = 1e-6;
// the 74LS122's and 74LS123's K (TI SDLS043): 0.33 from 1 µF, below it its figure 7's, read at each half decade
const FIG7 = [[-10, 0.495], [-9.5, 0.408], [-9, 0.363], [-8.5, 0.342], [-8, 0.328], [-7.5, 0.32], [-7, 0.316], [-6, 0.315]];
export function k123(farads) {
  if (farads >= UF) return 0.33;
  const x = Math.max(-10, Math.log10(farads)), i = Math.max(1, FIG7.findIndex(([d]) => d >= x)), [a, ka] = FIG7[i - 1], [b, kb] = FIG7[i];
  return ka + ((kb - ka) * (x - a)) / (b - a);
}

// pulse k's logic: `on` the level whose rise starts it, `rest` what allows one more start (`on` low, before that rise),
// `clr` its clear (active low), `again` whether a trigger prolongs it, `hold` whether one too early is ignored. (`on` one
// step after the clear and the rest, so that its edge finds them settled, in VHDL and in Verilog; allowed while mark is
// used: each start takes it, the rest gives it back)
function unit(k, { on, rest = null, clr = null, again = true, hold = false }) {
  const ok = [`mark${k} = used${k}`, ...(!again ? [`st${k} = '0'`] : hold ? [`(st${k} = '0' or hold${k} = '0')`] : [])].join(' and ');
  const edge = (sens, first, then) => ['-- silinx: ignore data-as-clock', `process (${[...sens, `on${k}`].join(', ')})`, 'begin', ...first, `  ${first.length ? 'elsif' : 'if'} rising_edge(on${k}) then`, `    ${then}`, '  end if;', 'end process;'];
  return {
    decl: [`signal rst${k}, arm${k}, t${k}, on${k} : std_logic;`, `signal used${k}, st${k}, go${k}_i : std_logic := '0';`, `signal mark${k} : std_logic := '1';`],
    body: [`rst${k} <= ${clr ? `${clr} and ` : ''}not done${k};`, `t${k} <= ${on};`, `arm${k} <= ${rest ?? `not (${on})`};`, `on${k} <= t${k};`,
      `process (arm${k}, used${k})`, 'begin', '  -- silinx: ignore latch', `  if arm${k} = '1' then mark${k} <= used${k}; end if;`, 'end process;',
      ...edge([], [], `if mark${k} = used${k} then used${k} <= not used${k}; end if;`),
      ...edge([`rst${k}`], [`  if rst${k} = '0' then st${k} <= '0';`], `if ${ok} then st${k} <= '1'; end if;`),
      ...edge([], [], `if rst${k} = '1' and ${ok} then go${k}_i <= not go${k}_i; end if;`),
      `go${k} <= go${k}_i;`, `q${k} <= st${k};`, `q${k}_n <= not st${k};`],
  };
}

/** A monostable: its pins, its units' logic, `pulse` its timing: k (a number, or by its capacitor), the resistors, the
 *  capacitors and the lengths its data sheet takes ([least, most]), rint its own resistor, ground: its Cext pin is
 *  the chip's ground, hold(farads, seconds): how long a trigger is ignored. */
function mono(type, title, tpd, pins, units, pulse, note, { family = 'ttl', chip = null } = {}) {
  const all = pins.map((p) => (p.dir === 'nc' && p.name !== 'NC' ? { ...p, unread: true, timing: p.port.slice(0, 2) } : p)), at = (port) => all.find((p) => p.port === port)?.n;
  const d = ic(type, title, tpd, all, { decl: [], body: [] }, family, null, chip), us = units.map((u, i) => unit(i + 1, u)), entity = `ic${type}_core`;
  const more = units.flatMap((u, i) => [{ port: `done${i + 1}`, dir: 'in' }, ...(u.hold ? [{ port: `hold${i + 1}`, dir: 'in' }] : []), { port: `go${i + 1}`, dir: 'out' }]);
  return { ...d, note, core: { entity, vhdl: coreVhdl(entity, [...all, ...more], { decl: us.flatMap((u) => u.decl), body: us.flatMap((u) => u.body) }) },
    pulse: { ...pulse, units: units.map((u, i) => ({ k: i + 1, q: at(`q${i + 1}`), qn: at(`q${i + 1}_n`), cx: at(`cx${i + 1}`), rc: at(`rc${i + 1}`), rint: at(`rint${i + 1}`) ?? null })) } };
}
const X = "Without them, or outside those values, its length is not known and its outputs read X.";
const nc = (...ns) => ns.map((n) => [n, 'NC', 'nc', `nc${n}`]);

// ------------------------------------------------------------------ not retriggerable: 74121 (TI SDLS042A), 74221 (TI SDLS213B)
const c74121 = mono('74121', 'Monostable, Schmitt-trigger input', 35, M14([[1, `Q${BAR}`, 'out', 'q1_n'], [3, 'A1', 'in', 'a1'], [4, 'A2', 'in', 'a2'], [5, 'B', 'in', 'b'], [6, 'Q', 'out', 'q1'], [7, 'GND', 'gnd'],
  [9, 'Rint', 'nc', 'rint1'], [10, 'Cext', 'nc', 'cx1'], [11, 'Rext/Cext', 'nc', 'rc1'], [14, 'VCC', 'vcc'], ...nc(2, 8, 12, 13)]),
[{ on: '(not a1 or not a2) and b', again: false }], { k: Math.LN2, r: [1.4 * K, 40 * K], c: [0, 1000 * UF], t: [40 * NF, null], rint: 2 * K },
`Its pulse lasts 0.7 × R × C: R from Rext/Cext to the supply's + (1.4 kΩ to 40 kΩ), or its own 2 kΩ with Rint on the supply's +; C between Cext and Rext/Cext (up to 1000 µF); 40 ns at least. ${X}`, { chip: 'SN74121' });
const DUAL123 = () => [[1, `1A${BAR}`, 'in', 'a1_n'], [2, '1B', 'in', 'b1'], [3, `1CLR${BAR}`, 'in', 'clr1_n'], [4, `1Q${BAR}`, 'out', 'q1_n'], [5, '2Q', 'out', 'q2'], [6, '2Cext', 'nc', 'cx2'], [7, '2Rext/Cext', 'nc', 'rc2'], [8, 'GND', 'gnd'],
  [9, `2A${BAR}`, 'in', 'a2_n'], [10, '2B', 'in', 'b2'], [11, `2CLR${BAR}`, 'in', 'clr2_n'], [12, `2Q${BAR}`, 'out', 'q2_n'], [13, '1Q', 'out', 'q1'], [14, '1Cext', 'nc', 'cx1'], [15, '1Rext/Cext', 'nc', 'rc1'], [16, 'VCC', 'vcc']];
// (its clear's rise starts a pulse only if A̅ was high or B low while it was last inactive: the latch before it)
const c74221 = mono('74221', 'Dual monostable, Schmitt-trigger input, clear', 35, M16(DUAL123()),
  [1, 2].map((k) => ({ on: `clr${k}_n and not a${k}_n and b${k}`, clr: `clr${k}_n`, again: false, rest: `clr${k}_n and (a${k}_n or not b${k})` })),
  { k: Math.LN2, r: [1.4 * K, 100 * K], c: [0, 1000 * UF], t: [40 * NF, null] },
  `Its pulses last 0.7 × R × C: R from Rext/Cext to the supply's + (1.4 kΩ to 100 kΩ); C between Cext and Rext/Cext (up to 1000 µF); 40 ns at least. ${X}`);

// ------------------------------------------------------------------ retriggerable: 74122, 74123 (TI SDLS043), the 74HC123 (TI SCHS142F), the 74AHCT123 (TI SCLS420H)
const LS = { k: k123, r: [5 * K, 260 * K], c: [0.1 * NF, null], t: [40 * NF, null], ground: true, hold: (c) => 220 * c };
const EARLY = 'A new trigger in its first 0.22 ns per pF is ignored.';
const LS_NOTE = 'K 0.33 from 1 µF, by its data sheet\'s figure 7 below it (0.316 at 100 nF, 0.328 at 10 nF, 0.363 at 1 nF, 0.495 at 100 pF; its table\'s 4 to 5 µs at 10 kΩ and 1 nF is not that figure\'s 3.6 µs)';
const c74122 = mono('74122', 'Retriggerable monostable, clear', 23, M14([[1, 'A1', 'in', 'a1'], [2, 'A2', 'in', 'a2'], [3, 'B1', 'in', 'b1'], [4, 'B2', 'in', 'b2'], [5, `CLR${BAR}`, 'in', 'clr_n'], [6, `Q${BAR}`, 'out', 'q1_n'], [7, 'GND', 'gnd'],
  [8, 'Q', 'out', 'q1'], [9, 'Rint', 'nc', 'rint1'], [11, 'Cext', 'nc', 'cx1'], [13, 'Rext/Cext', 'nc', 'rc1'], [14, 'VCC', 'vcc'], ...nc(10, 12)]),
[{ on: 'clr_n and (not a1 or not a2) and b1 and b2', clr: 'clr_n', hold: true }], { ...LS, rint: 10 * K },
`Its pulse lasts K × R × C, ${LS_NOTE}: R from Rext/Cext to the supply's + (5 kΩ to 260 kΩ), or its own 10 kΩ with Rint on the supply's +; C between Cext and Rext/Cext (100 pF or more). ${EARLY} ${X}`);
const dual = (hold) => [1, 2].map((k) => ({ on: `clr${k}_n and not a${k}_n and b${k}`, clr: `clr${k}_n`, hold }));
const c74123 = mono('74123', 'Dual retriggerable monostable, clear', 23, M16(DUAL123()), dual(true), LS,
  `Its pulses last K × R × C, ${LS_NOTE}: R from Rext/Cext to the supply's + (5 kΩ to 260 kΩ); C between Cext and Rext/Cext (100 pF or more). ${EARLY} ${X}`);
const hc123 = mono('74HC123', 'Dual retriggerable monostable, clear, CMOS', 25, M16(DUAL123()), dual(false), { k: 0.45, r: [5 * K, null], c: [1 * NF, null], t: [null, null] },
  `Its pulses last 0.45 × R × C (at 5 V): R from Rext/Cext to the supply's + (5 kΩ or more); C between Cext and Rext/Cext (1 nF or more, where its data sheet's graph starts). ${X}`, { family: 'cmos', chip: 'CD74HC123' });
const ahct123 = mono('74AHCT123', 'Dual retriggerable monostable, clear, TTL-level CMOS', 7, M16(DUAL123()), dual(true), { k: 1, r: [1 * K, null], c: [1 * NF, null], t: [null, null], hold: (c, t) => 0.3 * t },
  `Its pulses last R × C: R from Rext/Cext to the supply's + (1 kΩ or more); C between Cext and Rext/Cext (1 nF or more). A trigger in the first 0.3 of its length is ignored. ${X}`, { family: 'cmos', chip: 'SN74AHCT123A' });

// ------------------------------------------------------------------ the 4000's: 4098 (TI SCHS065C), 4528 (Fairchild DS005998, onsemi MC14528B/D), 4538 (onsemi MC14538B/D, TI SCHS093C)
const DUAL4000 = (rst, up, dn, cx, rc) => [[1, `${cx}1`, 'nc', 'cx1'], [2, `${rc}1`, 'nc', 'rc1'], [3, `${rst}${BAR}1`, 'in', 'clr1_n'], [4, `${up}1`, 'in', 'up1'], [5, `${dn}1`, 'in', 'dn1'], [6, 'Q1', 'out', 'q1'], [7, `Q${BAR}1`, 'out', 'q1_n'], [8, 'VSS', 'gnd'],
  [9, `Q${BAR}2`, 'out', 'q2_n'], [10, 'Q2', 'out', 'q2'], [11, `${dn}2`, 'in', 'dn2'], [12, `${up}2`, 'in', 'up2'], [13, `${rst}${BAR}2`, 'in', 'clr2_n'], [14, `${rc}2`, 'nc', 'rc2'], [15, `${cx}2`, 'nc', 'cx2'], [16, 'VDD', 'vcc']];
const edges = [1, 2].map((k) => ({ on: `up${k} or not dn${k}`, clr: `clr${k}_n` }));
const c4098 = mono('4098', 'Dual monostable, retriggerable, reset', 250, M16(DUAL4000('RESET', '+TR', '-TR', 'CX', 'RXCX')), edges, { k: 0.5, r: [5 * K, 10 * M], c: [10 * NF, 100 * UF], t: [null, null], ground: true },
  `Its pulses last 0.5 × R × C: R from RXCX to the supply's + (5 kΩ to 10 MΩ); C between CX and RXCX (10 nF to 100 µF). Q̅ on -TR, or Q on +TR, makes it not retriggerable. ${X}`, { family: 'cmos' });
const c4528 = mono('4528', 'Dual monostable, retriggerable, resettable', 230, M16(DUAL4000('CD', 'A', 'B', 'CX', 'RXCX')), edges, { k: 0.2 * Math.log(5), r: [5 * K, 1 * M], c: [10 * NF, null], t: [null, null], ground: true },
  `Its pulses last 0.2 × R × C × ln(VDD), 0.32 × R × C at 5 V: R from RXCX to the supply's + (5 kΩ to 1 MΩ); C between CX and RXCX (10 nF or more). Q̅ on B, or Q on A, makes it not retriggerable. ${X}`, { family: 'cmos', chip: 'CD4528BC' });
const c4538 = mono('4538', 'Dual precision monostable, retriggerable, resettable', 300, M16(DUAL4000('RESET', 'A', 'B', 'CX', 'RXCX')), edges, { k: 1, r: [5 * K, null], c: [0, null], t: [10 * UF, null], ground: true },
  `Its pulses last R × C: R from RXCX to the supply's + (5 kΩ or more); C between CX and RXCX; 10 µs at least. Q̅ on B, or Q on A, makes it not retriggerable. ${X}`, { family: 'cmos', chip: 'MC14538B' });

/** The monostables (#9237), as the library lists them. */
export const MONOSTABLE_ICS = [c74121, c74122, c74123, hc123, ahct123, c74221, c4098, c4528, c4538];
