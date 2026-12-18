// Silinx - whether the open project has no device on its bench, on the page (#3780, #7892: no kind of project): <html
// data-no-device> while one is open (core/project-devices.js noDevice, here with no import), so that the editors (loaded
// without the app too: a link's page, their unit tests) hide what is a device's (its primitives, their Xilinx
// equivalents) without importing the app; its HDL shown as any project's (#7892).
// <html data-no-project> while none is open (#4257, #4322: the side panel's Start tab, and Collaboration's since #4619). No imports.

/** Marks the page with whether a project is open (null: none open) and whether its bench holds no device. */
export function setDeviceFlag(pj) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (pj) delete root.dataset.noProject; else root.dataset.noProject = '';
  // (its bench's devices as it was read, #7892; one read without its bench: one FPGA's, no stored profile or kind read, #7925)
  const none = Array.isArray(pj?.onBench) && !pj.onBench.length;
  if (pj && none) root.dataset.noDevice = ''; else delete root.dataset.noDevice;
}
/** Whether a project with no device on its bench is open. */
export const noDeviceOpen = () => globalThis.document?.documentElement.dataset.noDevice != null;
