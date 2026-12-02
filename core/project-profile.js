// A project's profile (#5440, roadmap #5416's phase 4: every project a System): the node kinds its System allows, each
// profile containing the one before: Digital Logic ⊂ FPGA ⊂ Embedded / SoC ⊂ System. It replaces the project's kind.
// Read from silinx.json's `profile` (written for every project since its version 2, #5907), else, a description of before
// read as it is, its kind (none: FPGA; 'design': Digital Logic; 'system': System). Widening allows more node kinds and
// converts nothing; narrowing is refused while a node of the project's System would not be allowed. Systems' profiles
// (Embedded / SoC, System) are off in a release (#5202). One set of rules and messages for the interface, the stores and
// the MCP server. Isomorphic module (browser + Node).
import { systemsOn, SYSTEMS_OFF } from './build-channel.js';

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
/** Whether the profile `id` is offered in this build (a release: Digital Logic and FPGA only, #5202). */
export const profileOn = id => !!profileById(id) && (!systemProfile(id) || systemsOn());
/** The profiles offered in this build. */
export const offeredProfiles = () => PROFILES.filter(p => profileOn(p.id));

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

/** Why the project `name` cannot take the profile `to`, its System's `nodes` as it would be ({ id, kind }), or null: no
 *  such profile, not in this build, or a node it does not allow (named). */
export function profileRefusal(name, to, nodes = []) {
  const p = profileById(to);
  if (!p) return `no profile '${to}' (the profiles: ${PROFILES.map(x => x.id).join(', ')})`;
  if (!profileOn(to)) return SYSTEMS_OFF;
  const out = nodes.filter(n => !p.nodes.includes(n.kind));
  if (!out.length) return null;
  const named = out.map(n => `${n.id} (${n.kind})`).join(', ');
  return `the project '${name}' cannot be ${p.label}: ${out.length > 1 ? 'its nodes' : 'its node'} ${named} ${out.length > 1 ? 'are' : 'is'} not allowed (${p.label} allows ${p.nodes.join(', ')})`;
}

/** Why a System of the profile `id` (a project's, profileOf's) cannot have a node of kind `kind`, or null (an unknown
 *  profile: no rule; #5910: a node added in the System editor or by the MCP's edit_system as a profile change's check). */
export function nodeKindRefusal(id, kind) {
  const p = profileById(id);
  if (!p || p.nodes.includes(kind)) return null;
  // (the remedy: a second device on its bench, a multi-device project's, #6906; an Embedded / SoC project's a System's
  // already, its profile the MCP's, #6182)
  const how = id === 'embedded' ? 'set_design_properties\' profile system changes it' : 'a second device placed on its bench makes it a multi-device project';
  return `${/^[AEIOF]/.test(p.label) ? 'an' : 'a'} ${p.label} project's System has no ${kind} node (${p.label} allows ${p.nodes.join(', ')}: ${how})`;
}

/** The profile whose node kinds a System document of the project `pj` keeps to (#5910): its own when it is a System's
 *  (Embedded / SoC, System: its System its profile's); none for a Digital Logic or an FPGA project (a System document of
 *  theirs is not their System: no rule, as before). */
export const systemRuleProfile = pj => (systemProfile(profileOf(pj)) ? profileOf(pj) : null);

/** What a profile change did, said (the interface's console and the MCP's result, #5440). */
export const profileChangedText = (name, to) => `${name}: ${profileById(to).label} now: its System may have ${profileById(to).nodes.join(', ')} nodes (nothing converted, nothing deleted).`;

/** Whether going from the profile `from` to `to` narrows it. */
export const narrows = (from, to) => RANK[to] < RANK[from];
