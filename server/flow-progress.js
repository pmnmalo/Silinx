// The progress of an implementation flow's run (ISE, Quartus, Vivado, the open toolchain), read from the markers its script
// prints: "=== SILINX STEP <step> ===", "=== SILINX FAILED <step> …", "=== SILINX DONE ===" (#10853).

/** The reader of a run's lines, for runCommand's `onLine`: `result`'s currentStep, completedSteps and failedStep follow the
 *  markers, `job.result` set at each step's start, so that the job shows it while it runs. Any other line is left. */
export const progressReader = (job, result) => line => {
  let m = /^=== SILINX STEP (\w+) ===/.exec(line);
  if (m) { if (result.currentStep) result.completedSteps.push(result.currentStep); result.currentStep = m[1]; job.result = result; }
  m = /^=== SILINX FAILED (\w+)/.exec(line);
  if (m) { result.failedStep = m[1]; result.currentStep = null; }
  if (/^=== SILINX DONE ===/.test(line)) { if (result.currentStep) result.completedSteps.push(result.currentStep); result.currentStep = null; }
};
