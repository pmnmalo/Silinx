// Silinx toolchain - the constraints formats' registry (#6070, the architecture audit #5902): each format's id (a
// family's FAMILY_INFO.constraints, family.js; the UCF the default), its file's extension, its label, the command that
// places a port (the checks' messages), the keywords of an I/O standard, a drive and a slew in the messages, and the
// names of a bus's bits it writes ('model', x<1>, as the interface's model has them; 'nextpnr', x[1]). Data only: the
// formats' readers and writers are their modules' (ucf.js, pcf.js, …), the checks core/constraints-check.js's. Isomorphic.

/** The formats, in the order the toolchain added them. */
export const CONSTRAINTS_FORMATS = Object.freeze([
  { id: 'ucf', ext: '.ucf', label: 'UCF', pinCommand: null, keys: null, names: 'model' },
  { id: 'pcf', ext: '.pcf', label: 'PCF', pinCommand: 'set_io', keys: null, names: 'nextpnr' },   // (the iCE40's, #2296)
  { id: 'lpf', ext: '.lpf', label: 'LPF', pinCommand: 'LOCATE COMP', keys: { iostandard: 'IO_TYPE', drive: 'DRIVE', slew: 'SLEWRATE' }, names: 'nextpnr' },   // (the ECP5's, #2302)
  { id: 'cst', ext: '.cst', label: 'CST', pinCommand: 'IO_LOC', keys: { iostandard: 'IO_TYPE', drive: 'DRIVE' }, names: 'nextpnr' },   // (the Gowin's, #2303)
  { id: 'ccf', ext: '.ccf', label: 'CCF', pinCommand: 'NET', keys: { drive: 'DRIVE', slew: 'SLEW' }, names: 'nextpnr' },   // (the GateMate's, #2431)
  { id: 'xdc', ext: '.xdc', label: 'XDC', pinCommand: 'get_ports', keys: { iostandard: 'IOSTANDARD', drive: 'DRIVE', slew: 'SLEW' }, names: 'model' },   // (the 7-series', #3142)
  { id: 'qsf', ext: '.qsf', label: 'QSF', pinCommand: 'set_location_assignment', keys: { iostandard: 'IO_STANDARD' }, names: 'model' },   // (the Intel families', #5376)
  { id: 'pdc', ext: '.pdc', label: 'PDC', pinCommand: 'ldc_set_location', keys: { iostandard: 'IO_TYPE', drive: 'DRIVE', slew: 'SLEWRATE' }, names: 'nextpnr' },   // (the Lattice Nexus's, #9212)
].map(f => Object.freeze(f)));

/** The formats' extensions ('.ucf', …), and their ids as a regular expression's alternation ('ucf|pcf|…'): the lists the
 *  IDE matched by hand (#6071). */
export const CONSTRAINTS_EXTS = Object.freeze(CONSTRAINTS_FORMATS.map(f => f.ext));
export const CONSTRAINTS_ALT = CONSTRAINTS_FORMATS.map(f => f.id).join('|');

/** A format by its id, or null. */
export const constraintsFormat = id => CONSTRAINTS_FORMATS.find(f => f.id === id) ?? null;
