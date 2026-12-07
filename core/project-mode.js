// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's mode (roadmap #5753, its phase 1 #5754): Circuit, Board or System, what New Project asks first and what a
// project is said to be. A layer over the profiles (core/project-profile.js, #5440), nothing new on disk: Circuit is the
// Digital Logic profile (elementary components and drawings, no board), Board the FPGA profile (one board, its flow, its
// emulator and its programming), System the Embedded / SoC and System profiles (several devices linked, the System
// document). A project of before is read in its mode as it is (its profile, itself read from its old kind). Systems are off
// in a release (#5202). Isomorphic module (browser + Node).
import { systemsOn, SYSTEMS_OFF } from './build-channel.js';
import { profileById, profileOf } from './project-profile.js';
import { mcuBoard } from './system-doc.js';

/** The modes, each with: its label (the console's), the profiles it covers, a new project's profile, the kind New Project
 *  creates (core/project-kind.js: 'design', 'fpga', 'system'), what it starts with (#6906: New Project's Start with, its
 *  card's name `startLabel`, the MCP's `start`), what it is for (the card's words) and `short`, the MCP server's words for
 *  it (its arguments' size limits, #4752, #5097). */
export const MODES = [
  { id: 'circuit', label: 'Circuit', profiles: ['logic'], profile: 'logic', kind: 'design', start: 'circuit', startLabel: 'Circuit',
    about: 'No device at start: a breadboard and its supply on its bench, where gates, flip-flops and chips are wired; schematics, truth tables and state machines, drawn and simulated.',
    short: 'no device' },
  { id: 'board', label: 'Board', profiles: ['fpga'], profile: 'fpga', kind: 'fpga', start: 'single', startLabel: 'Single device',
    about: 'One device at start: an FPGA, an evaluation board, a processor or a processor board, with its flow, its emulator and its programming.',
    short: 'one device, the default' },
  { id: 'system', label: 'System', profiles: ['embedded', 'system'], profile: 'system', kind: 'system', start: 'multi', startLabel: 'Multi-device',
    about: 'Several devices at start, linked on one bench (UART, SPI, Pmods): FPGA boards and microcontrollers, cabled, simulated as one.',
    short: 'devices linked' },
];
/** What a new project starts with (#6906's phase 2, New Project's Start with, the MCP's start): circuit, single, multi;
 *  the mode whose plans make it (core/mode-change.js). */
export const STARTS = MODES.map(m => m.start);
/** The mode of what a project starts with (`start`: circuit, single or multi), or undefined (none given, or not one). */
export const startMode = start => MODES.find(m => m.start === start)?.id;
/** What a project of the mode `id` starts with, the MCP's word for it. */
export const modeStart = id => modeById(id)?.start ?? id;
/** What the project `pj` (its silinx.json) starts with, its mode's start (#7734: the MCP's `start`, project_info's and
 *  list_projects', its `mode` their deprecated name): circuit, single or multi. */
export const startOf = pj => modeStart(modeOf(pj));
/** A mode by its id, or null. */
export const modeById = id => MODES.find(m => m.id === id) || null;
/** The mode of the profile `id` (Board for an unknown one, as profileOf reads a project with none). */
export const profileMode = id => MODES.find(m => m.profiles.includes(id))?.id ?? 'board';
/** A project's mode (its silinx.json): its profile's; a System of one processor board with its board named, Board (#5756:
 *  core/processor-board.js). */
export const modeOf = pj => (profileMode(profileOf(pj)) === 'system' && mcuBoard(pj?.board) ? 'board' : profileMode(profileOf(pj)));
/** Whether the mode `id` is offered in this build (System: not in a release, #5202). */
export const modeOn = id => !!modeById(id) && (id !== 'system' || systemsOn());
/** What a project of each mode is called (#6906's phase 5, #7094: its start's term). */
export const PROJECT_TERM = Object.freeze({ circuit: 'Circuit project', board: 'single device project', system: 'multi-device project' });
/** What a project of each mode is, in a sentence (#7094: its start's words): a circuit, a single device, a multi-device project. */
export const START_PHRASE = Object.freeze({ circuit: 'a circuit', board: 'a single device', system: 'a multi-device project' });

/** The profile a new project of the mode `mode` gets, `profile` given or not (the MCP's new_project: a finer one of the
 *  mode's), or { error }: no such mode, not in this build, or a profile not of the mode. */
export function newProjectProfile(mode, profile) {
  const m = modeById(mode);
  if (!m) return { error: `no mode '${mode}' (the modes: ${MODES.map(x => x.id).join(', ')})` };
  if (!modeOn(mode)) return { error: SYSTEMS_OFF };
  if (profile === undefined) return { profile: m.profile };
  if (!m.profiles.includes(profile)) {
    const p = profileById(profile);
    return { error: `profile ${profile}${p ? ` (${p.label})` : ''} is not of the mode ${mode} (${m.label}: ${m.profiles.join(', ')})` };
  }
  return { profile };
}
