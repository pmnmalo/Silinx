// The language tests' own designs for the check against the other simulators (#11114): `node --import scripts/sim-check-capture.mjs
// test/lang-x.test.js` runs the test as it is, and each design it simulates is written to the file SIM_CHECK_CAPTURE names, a JSON line each:
// { sources, top, until, errors: how many }. So a new test's designs enter the check by themselves.
import { registerHooks } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const REAL = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'core', 'compile.js')).href, OURS = `${REAL}?sim-check`;
if (process.env.SIM_CHECK_CAPTURE) registerHooks({
  resolve(name, context, next) {
    const r = next(name, context);
    return r.url === REAL && /\/test\/[^/]*$/.test(context.parentURL ?? '') ? { ...r, url: OURS } : r;
  },
  load(url, context, next) {
    if (url !== OURS) return next(url, context);
    return { format: 'module', shortCircuit: true, source: `
import fs from 'node:fs';
import * as real from ${JSON.stringify(REAL)};
export * from ${JSON.stringify(REAL)};
export ${'function'} simulate(sources, top, o = {}) {
  const was = sources.map(s => ({ ...s })), r = real.simulate(sources, top, o);
  fs.appendFileSync(process.env.SIM_CHECK_CAPTURE, JSON.stringify({ sources: was, top, until: Number.isFinite(o.until) ? o.until : null, generics: o.generics, plusargs: o.plusargs, errors: r.errors?.length ?? 0 }) + '\\n');
  return r;
}` };
  },
});
