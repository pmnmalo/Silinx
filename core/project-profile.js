// A project's profile (#5440, roadmap #5416's phase 4: every project a System): the node kinds its System allows, each
// profile containing the one before: Digital Logic ⊂ FPGA ⊂ Embedded / SoC ⊂ System. It replaces the project's kind.
// Read from silinx.json's `profile` (written for every project since its version 2, #5907), else, a description of before
// read as it is, its kind (none: FPGA; 'design': Digital Logic; 'system': System). Since #6906 (no project modes) a
// profile is only kept, as the bench's shape makes it: no profile change of its own, no node kind refused by one.
// Isomorphic module (browser + Node).

/** The profiles, narrowest first: id, label (the interface's), the node kinds a System of theirs may have. A design
 *  node: a design and simulation project's drawings (no board); a circuit: a breadboard's (#3897, #5215). */
export const PROFILES = [
  { id: 'logic', label: 'Digital Logic', nodes: ['design', 'circuit'] },
  { id: 'fpga', label: 'FPGA', nodes: ['design', 'circuit', 'fpga'] },
  { id: 'embedded', label: 'Embedded / SoC', nodes: ['design', 'circuit', 'fpga', 'mcu'] },
  { id: 'system', label: 'System', nodes: ['design', 'circuit', 'fpga', 'mcu', 'terminal', 'broker'] },   // (an MQTT broker, #5500, #5910)
];
const RANK = Object.fromEntries(PROFILES.map((p, i) => [p.id, i]));
/** A profile by its id, or null. */
export const profileById = id => PROFILES.find(p => p.id === id) || null;
/** Whether the profile `id` has a System document of its own (Embedded / SoC, System): its top a System. */
export const systemProfile = id => RANK[id] >= RANK.embedded;

/** A project's profile (its silinx.json): its own, else its kind's (#5440: today's projects read as they are). */
export function profileOf(pj) {
  if (profileById(pj?.profile)) return pj.profile;
  return pj?.kind === 'design' ? 'logic' : pj?.kind === 'system' ? 'system' : 'fpga';
}

/** The project `pj` with the profile `id` written as it is kept (#5907, silinx.json version 2: its profile, whichever it
 *  is; the old kind never written again). */
export function withProfile(pj, id) {
  const out = { ...pj };
  delete out.kind;
  out.profile = id;
  return out;
}

// (no node kind refused by a profile, no profile change of its own since #6906's phase 4: nodeKindRefusal,
// systemRuleProfile, profileRefusal, profileChangedText, core/profile-change.js gone)
