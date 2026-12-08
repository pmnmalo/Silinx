// Silinx - the open project's kind on the page (#3780): <html data-project-kind="design"> while a design and simulation
// project is open, so that the editors (loaded without the app too: a link's page, their unit tests) hide what is a
// device's (its primitives, their Xilinx equivalents) without importing the app; its HDL shown as any project's (#7892).
// <html data-no-project> while none is open (#4257, #4322: the side panel's Start tab, and Collaboration's since #4619). No imports.

/** Marks the page with the project's kind, and whether one is open (null: none open). */
export function setKindFlag(pj) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (pj) delete root.dataset.noProject; else root.dataset.noProject = '';
  // (its profile Digital Logic: silinx.json's since its version 2, #5907; a description of before, its kind)
  if (pj?.profile === 'logic' || (pj?.profile === undefined && pj?.kind === 'design')) root.dataset.projectKind = 'design'; else delete root.dataset.projectKind;
}
/** Whether a design and simulation project is open. */
export const designKind = () => globalThis.document?.documentElement.dataset.projectKind === 'design';
