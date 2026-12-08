// The reactive model's C on the PIC24 (#5552, core/reactive-c-pic24.js) as programs for @silinx/xc16's tests (#5938):
// each drawing of the examples (traffic's state machine and lamps, lock's ASM chart and Petri net) and of the edge cases,
// and the timer's, its unit with the node's main.c (test/node-main-helpers.mjs, as the PIC24 node's), its model with it.
// Run, it writes them as @silinx/xc16's oracle programs (packages/silinx-xc16/build/oracle-reactive/<module>/), which
// XC16 v2.10 builds (build/oracle.sh) as the package does: the same .hex (build/oracle-reactive.json).
//   usage: node test/xc16-reactive-programs.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawingToReactive } from '../core/reactive-from.js';
import { generatePic24Unit } from '../core/reactive-c-pic24.js';
import { pic24Main } from './node-main-helpers.mjs';
import { EDGES, EXAMPLE_DRAWINGS, readJson, timerModel } from './reactive-lib.mjs';

const modelOf = (kind, doc) => drawingToReactive(kind, doc).model;

/** [{ model, unit (generatePic24Unit's), files: { name: text } }]: each drawing's program. */
export function reactivePrograms() {
  const models = [...EXAMPLE_DRAWINGS.map(([kind, file]) => modelOf(kind, readJson(file))), ...EDGES.map(([kind, make]) => modelOf(kind, make())), timerModel()];
  return models.map((model) => {
    const unit = generatePic24Unit(model);
    return { model, unit, files: { [unit.filename]: unit.code, 'main.c': pic24Main('pic', [{ module: model.name, file: unit.filename }], { mark: 'its test\'s harness' }) } };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../packages/silinx-xc16/build/oracle-reactive');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const { model, files } of reactivePrograms()) {
    fs.mkdirSync(path.join(dir, model.name), { recursive: true });
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, model.name, f), text);
  }
  console.log(fs.readdirSync(dir).join(' '));
}
