// The check of an HDL file as one types, off the page's thread (#4773, web/js/hdl-check-client.js): core/hdl-check.js,
// the project's parses kept here from one check to the next (core/compile.js), so that a key typed parses its file only.
import { hdlCheck } from '/core/hdl-check.js';
import { loadInterfaces } from '/core/verilog/sv-interfaces-lazy.js';

// (SystemVerilog's interfaces' flattening, loaded on first use, #8034: awaited before the first check; resolved, the checks
// keep their order)
const ready = loadInterfaces().catch(() => {});

self.onmessage = async ({ data: { id, job, chip } }) => {
  await ready;
  let out;
  // (Check for a Chip's run, #11127, and a chip project's export, #11128, in a Worker of its own: its checks loaded with it)
  if (chip) {
    try { out = { id, result: (await import('/core/chip-export.js')).chipRun(chip.sources, chip.top, chip.options) }; } catch (e) { out = { id, error: e.message }; }
    self.postMessage(out);
    return;
  }
  try { out = { id, ...hdlCheck({ ...job, keep: true }) }; } catch (e) { out = { id, error: e.message }; }
  self.postMessage(out);
};
