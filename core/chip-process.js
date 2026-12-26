// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a project for a chip's flow is made with (#11128): the processes it is offered for, those tried only, and its clock's
// period. Light: the export's window reads it (web/js/project-zip-dialogs.js) and the MCP's tool.

/** The processes: { id, label, pdk (LibreLane's --pdk) }. */
export const PROCESSES = Object.freeze([{ id: 'sky130', label: 'SKY130', pdk: 'sky130A' }].map(Object.freeze));
export const processOf = id => PROCESSES.find(p => p.id === id);

/** The clock's period, ns: the default (50 MHz, which the examples meet on SKY130), and the least and the most taken. */
export const PERIOD = 20;
const LEAST = 1, MOST = 10000;
/** What an export says of its period, met or not only once LibreLane has made the layout. */
export const periodNote = period => `LibreLane ends with an error (setup violations) when the design does not meet the ${period} ns period: give CLOCK_PERIOD a longer one in config.json.`;
/** Why `v` is no period of a chip's clock, or null. */
export const periodError = v => (/^\d+(\.\d{1,3})?$/.test(String(v).trim()) && +v >= LEAST && +v <= MOST ? null : `the clock period is a number of ns from ${LEAST} to ${MOST}, of 3 decimal places at most`);
