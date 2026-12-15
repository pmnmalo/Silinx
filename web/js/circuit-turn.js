// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Circuit editor's turns and mirrors of its selection (#4065, #7518, #8554; out of its mount, web/js/circuit-editor.js):
// a part (a breadboard with the parts on it, #4065) or several items together about the first part's pin 1 (#7518), turned
// a quarter clockwise, anticlockwise (`by` -1), or mirrored horizontally or vertically (#8554: a board, a shield, a
// breadboard not, their refusal in the console by applyEdit); their wires' ends with them while Keep connections (#4059).
// The toolbar's, the keys', the part menu's commands. Not in a read-only editor, nor while trying it out.
import { partDefOf, mirrorable } from '/core/circuit-parts.js';
import { rotatePart, mirrorPart } from '/core/circuit-edit.js';
import { rotateItems, mirrorItems } from '/core/circuit-group.js';

/** { turnable(), mirrorableSel(), mirrorableId(id), rotate(by), mirror(vertical) } of the editor: M() and sel() its current
 *  values, pick its selection of several items, keep() its Keep connections, applyEdit(r) its edit. */
export function mountCircuitTurn({ M, sel, pick, readOnly, trying, keep, applyEdit }) {
  const turnable = () => (pick.many() ? pick.items().some((x) => x.kind !== 'cable') : sel()?.kind === 'part');
  const mirrorableId = (id) => mirrorable(partDefOf(M().parts.find((p) => p.id === id)));
  const mirrorableSel = () => turnable() && pick.items().filter((x) => x.kind === 'part').every((x) => mirrorableId(x.id));
  const can = () => turnable() && !readOnly && !trying();
  const rotate = (by = 1) => { if (can()) applyEdit(pick.many() ? rotateItems(M(), pick.ids(), by, { keep: keep() }) : rotatePart(M(), sel().id, by, { keep: keep() })); };
  const mirror = (vertical = false) => { if (can()) applyEdit(pick.many() ? mirrorItems(M(), pick.ids(), { vertical, keep: keep() }) : mirrorPart(M(), sel().id, { vertical, keep: keep() })); };
  return { turnable, mirrorableSel, mirrorableId, rotate, mirror };
}
