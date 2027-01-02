// An editor renames or deletes a file, or the owner does, while the other works in it (#12001, #12287): a choice of the grid's runs
// (test/races/rename-grid.mjs: 256 cells, each at many moments), one of each fault it found. Every word typed is on the disk once, one
// undone is not, no tab is left of a file that is not there, and each tab left is saved again. More by hand: SILINX_GRID=<moments> (the
// whole grid, 48 of each cell: hours).
import './races/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CELLS, gridRun } from './races/rename-grid.mjs';

const ALL = Number(process.env.SILINX_GRID) || 0;
const wrong = r => {
  const out = [...(r.err ? [r.err] : []), ...r.check ?? [], ...(r.faults ?? []), ...(r.ghost ?? []).map(f => `a tab of ${f}`), ...(r.probe ?? []).filter(n => n !== 1 && n !== 'readonly').map(n => `a tab left is not saved: ${n}`)];
  const made = { OTHA: r.did, OTHB: r.again, OTHK: r.kept, REMA: true, GITA: r.prog };
  for (const [w, n] of Object.entries(r.words ?? {})) if (made[w] && !r.seen?.includes(w) && n !== (w === 'OTHA' && r.undid ? 'lost' : 1)) out.push(`${w}: ${n}`);
  return out;
};
const cell = id => CELLS.find(c => c.id === id);

const FOUND = [
  ['the owner\'s change of a drawing renamed, another program\'s write refusing that rename, is saved', 'drawing.edRename.opens.saves.plain.program', 1],
  ['another program\'s change of a drawing is no change of the owner\'s, once an editor renamed it', 'drawing.edRename.follows.types.typedBefore.program', 10],
  ['another program\'s change is in the owner\'s first save of a drawing just opened', 'drawing.edRename.opens.types.plain.program', 11],
  ['another program\'s change of a drawing just renamed is not lost with that rename', 'drawing.edRename.opens.saves.typedBefore.program', 8],
  ['an editor\'s change of a drawing renamed since is not put back as one of a file not shared', 'drawing.edRename.follows.saves.typedBefore.program', 28],
  ['what the owner undid in a drawing does not come back with its rename', 'drawing.edRename.follows.undoes.plain.alone', 0],
  ['a tab whose rename was refused is saved again', 'drawing.edRename.follows.undoes.typedBefore.alone', 2],
  ['what the owner undid in a text does not come back with its rename', 'text.edRename.follows.undoes.typedBefore.alone', 12],
  ['another program\'s change that only the owner\'s tab had goes with the rename', 'text.edRename.opens.again.plain.program', 21],
  ['what is typed after a save goes to the renamed file, what was saved not twice', 'text.edRename.opens.again.plain.program', 31],
  ['what is typed and saved in a tab opened as its file is renamed is kept', 'text.edRename.opens.again.typedBefore.alone', 45],
  ['another program\'s change goes to the renamed file once', 'text.edRename.follows.types.plain.program', 44],
  ['what the owner drew is kept when an editor\'s rename of that drawing is refused', 'drawing.bothRename.opens.saves.plain.program', 0],
  ['what is drawn in a drawing opened as its rename is made is kept', 'drawing.bothRename.opens.saves.plain.program', 14],
  ['a drawing deleted while the owner\'s save of it is on its way: that save is no other program\'s', 'drawing.edDelete.opens.saves.typedBefore.alone', 10],
  ['another program\'s change before the owner\'s save takes nothing off a drawing deleted', 'drawing.edDelete.follows.types.typedBefore.program', 26],
  ['what is drawn after an editor deleted the drawing is kept with another program\'s change', 'drawing.edDelete.follows.again.plain.program', 27],
  ['both renamed a text another program changed in the same lines: the editor\'s words are kept', 'text.bothRename.opens.saves.typedBefore.program', 18],
  ['both renamed a text: what the owner typed as it opened is in it once', 'text.bothRename.opens.types.typedBefore.alone', 19],
  ['a text deleted: what the owner typed twice is kept once', 'text.edDelete.opens.again.plain.program', 16],
  ['a text renamed: what the owner typed and saved as it opened is in it once', 'text.edRename.opens.saves.typedBefore.alone', 16],
  ['the sharing ended as an editor renames a text: the owner\'s tab of it is saved again', 'text.edRename.follows.stops.typedBefore.alone', 39],
  ['the sharing ended as an editor deletes a text: the owner\'s tab of it is saved again', 'text.edDelete.follows.stops.plain.alone', 39],
  ['the sharing ended as an editor renames a drawing just opened: the owner\'s tab of it is saved again', 'drawing.edRename.opens.stops.typedBefore.alone', 27],
  ['the sharing ended as an editor deletes a drawing: what the owner saves after it is not deleted', 'drawing.edDelete.opens.stops.plain.alone', 29],
];
for (const [what, id, i] of FOUND) test(`${what} (${id})`, async () => { const r = await gridRun(cell(id), i); assert.deepEqual(wrong(r), [], JSON.stringify(r)); });

test('the grid\'s cells: each is one of its own', () => { assert.equal(new Set(CELLS.map(c => c.id)).size, 256); });
if (ALL) for (const c of CELLS) test(`the grid: ${c.id}`, async () => { for (let i = 0; i < ALL; i++) { const r = await gridRun(c, i, { moments: Math.max(ALL, 2) }); assert.deepEqual(wrong(r), [], JSON.stringify(r)); } });
