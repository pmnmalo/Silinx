// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The words of a constraints file the text editor completes and explains (#6512): the top's ports (their direction and
// width), the board's pins (each with the resource it is wired to), the family's I/O standards and the format's keywords
// (UCF, PCF, LPF, CST, CCF, XDC, QSF, PDC, SDC). Its data the constraints' check's (core/constraints-diagnostics.js: the
// top's ports as core/board-constraints.js ucfPort makes them, the board's resources, the family's I/O standards).
// Isomorphic module, no imports.

const words = (s) => s.trim().split(/\s+/);
/** Each format's keywords. */
const KEYWORDS = {
  ucf: words('NET INST LOC IOSTANDARD PERIOD TNM_NET TIMESPEC TIMEGRP PULLUP PULLDOWN DRIVE SLEW FAST SLOW CLOCK_DEDICATED_ROUTE'),
  pcf: words('set_io set_frequency -nowarn -pullup'),
  xdc: words('set_property get_ports create_clock PACKAGE_PIN IOSTANDARD -dict -period -name -waveform PULLUP PULLDOWN DRIVE SLEW'),
  sdc: words('create_clock get_ports get_clocks set_input_delay set_output_delay -period -name -waveform'),
  qsf: words('set_location_assignment set_instance_assignment set_global_assignment -to -name IO_STANDARD'),
  lpf: words('LOCATE COMP SITE IOBUF PORT IO_TYPE PULLMODE DRIVE FREQUENCY'),
  cst: words('IO_LOC IO_PORT IO_TYPE PULL_MODE DRIVE'),
  ccf: words('Net Loc Pin_in Pin_out Pin_inout'),
  pdc: words('ldc_set_location ldc_set_port ldc_set_sysconfig create_clock get_ports -site -iobuf -name -period IO_TYPE PULLMODE DRIVE SLEWRATE'),
};
/** The formats (core/editor-langs.js's languages of a constraints file). */
export const CONSTRAINT_FORMATS = Object.keys(KEYWORDS);

const portDetail = (p) => `${p.dir ?? ''}${p.width > 1 ? ` [${p.msb ?? p.width - 1}:${p.lsb ?? 0}]` : ''}`.trim();

/** The words of a constraints file in the format `format`: [{ label, type (port, pin, constant, keyword), detail }],
 *  each label once (a pin of two resources: the first's), from `ports` (ucfPort's), `resources` (the board's: { name,
 *  label, pins }) and `iostandards`; [] for a format that is not one. */
export function constraintsWords(format, { ports = [], resources = [], iostandards = null } = {}) {
  if (!Object.hasOwn(KEYWORDS, format)) return [];
  const out = [], seen = new Set();
  const add = (w) => { if (w.label && !seen.has(w.label)) { seen.add(w.label); out.push(w); } };
  for (const p of ports ?? []) add({ label: p.name, type: 'port', detail: portDetail(p) });
  for (const r of resources ?? []) {
    (r.pins ?? []).forEach((pin, i) => add({ label: String(pin), type: 'pin', detail: `${r.name}${r.pins.length > 1 ? `[${i}]` : ''} · ${r.label ?? ''}`.replace(/ · $/, '') }));
  }
  for (const s of iostandards ?? []) add({ label: s, type: 'constant', detail: '' });
  for (const k of KEYWORDS[format]) add({ label: k, type: 'keyword', detail: '' });
  return out;
}
