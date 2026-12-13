// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's pins in the Design pane (#8302, the maintainer's of 2026-12-13): its top module's row has an [I/O Pins] tag
// that opens I/O Pin Planning for that device and module (web/js/device-menu.js pinsItem, the device's menu's I/O Pin
// Planning); a module that is not a top has none. The constraints files are no rows of it (#8069's gone): one per device
// and top module (core/top-constraints.js), the Files view lists them, Implement's Files page too (#4609).
import { pinsItem } from './device-menu.js';

/** The [I/O Pins] tag of a top module's row (a row tag, web/js/design.js treeItem's), or null: `node` the FPGA device
 *  whose top it is on a bench of several ({ id, module }), null for the project's one device. */
export function pinsTag(node = null) {
  const item = pinsItem(node ? { node: { ...node, kind: 'fpga' } } : {});
  return item ? { id: 'pins', text: 'I/O Pins', title: 'I/O Pin Planning', run: item.action } : null;
}
