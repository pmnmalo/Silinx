// Silinx - a System's stimulus file read and made (#5581's part 3, core/system-stimulus.js): its format, its name, a new one's
// text, its text read, without the run that sets its steps (the page's Simulation Properties list the files at its start,
// #5093). Isomorphic module.
export const STIMULUS_FORMAT = 'silinx-stimulus';
const STIMULUS_VERSION = 1;

/** Whether the path is a stimulus file's. */
export const isStimulusFile = p => /\.stim\.json$/i.test(String(p));

/** A new stimulus file's text: no control, nothing typed, no assertion. */
export const newStimulus = () => `${JSON.stringify({ format: STIMULUS_FORMAT, version: STIMULUS_VERSION, controls: [], type: [], expect: [] }, null, 2)}\n`;

/** A stimulus file's text read: { stimulus: { controls, type, expect } } or { error }. */
export function readStimulus(text) {
  let m;
  try { m = JSON.parse(text); } catch (e) { return { error: `not JSON: ${e.message}` }; }
  if (m?.format !== STIMULUS_FORMAT) return { error: `not a stimulus file (its format is not '${STIMULUS_FORMAT}')` };
  if (m.version !== STIMULUS_VERSION) return { error: `a stimulus file of version ${m.version}: this Silinx reads version ${STIMULUS_VERSION}` };
  for (const k of ['controls', 'type', 'expect']) if (m[k] != null && !Array.isArray(m[k])) return { error: `${k}: a list` };
  // (its assertions, #6555: core/system-expect.js)
  return { stimulus: { controls: m.controls || [], type: m.type || [], expect: m.expect || [] } };
}

/** Whether the stimulus sets a board's control (the boards emulated then: core/system-emu.js). */
export const setsControls = s => !!s?.controls?.length;
