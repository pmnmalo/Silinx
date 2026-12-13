// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's constraints files in the Design pane (#8069, the maintainer's of 2026-12-11): each its row under its device,
// after its modules (an FPGA single device project's, the project's constraints file; a multi-device project's FPGA
// node's, in its node's folder: core/flow-files.js flowFiles), its icon a constraints file's (UCF); opened (a
// double-click, Open) in I/O Pin Planning on the Design page, its Table, Board and Text views; its menu the file's.
// Implement's Files page lists them too (#4609); Emulate's, its own, goes with Emulate (#8051).
import { S, app } from './app.js';
import { flowFiles } from '/core/flow-files.js';
import { filesState } from './state-files.js';
import { fileKind } from './file-kind-icons.js';

/** The constraints files' rows: treeItem and select the Design pane's, ulOf(path) the list of its device's row, mark(paths)
 *  their git mark, menu(e, path, { open }) the file's menu (its Open I/O Pin Planning). */
export function constraintRows({ treeItem, select, ulOf, mark, menu }) {
  for (const { path } of flowFiles(S.project, filesState.fileTree || []).filter(f => f.kind === 'constraints')) {
    const open = () => openConstraints(path), k = fileKind(path);
    const it = treeItem({ label: path.split('/').pop(), title: path, ico: k.icon, key: `uc:${path}`, source: { file: path, pair: false }, mark: mark([path]),
      onSelect: () => select({ type: 'file', file: path }), onOpen: open, onContext: e => menu(e, path, { open }) });
    it.row.dataset.constraints = path;
    it.setLeaf();
    ulOf(path).append(it.li);
  }
}

/** The constraints file `path` opened in I/O Pin Planning: a multi-device project's FPGA node's, its node's; the project's,
 *  its top's; another, in its editor. */
async function openConstraints(path) {
  const node = (await import('./system-constraints-ui.js')).constraintsNode(path);
  if (node) return (await import('./system-constraints-ui.js')).openNodePins(node, { path });   // (its file, #8301)
  if (path === S.project?.constraints) return app.openPinPlanner();
  return app.openFile(path);
}
