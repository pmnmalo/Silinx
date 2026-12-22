// silinx-cortexa - how an instruction ends other than by its result (#4690): an exception of the architecture (Fault),
// taken by the core, and what the engine does not run (Stop), which ends the run, its reason said with the instruction
// and its address: an instruction it does not have, a state it does not model, or an encoding or a use the architecture
// calls UNPREDICTABLE (a real core does something, which nothing says). Never a guessed result.

export const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

/** The run ends here: `kind` 'unsupported' (the engine has it not) or 'unpredictable' (the architecture's word). */
export class Stop extends Error {
  constructor(kind, what) { super(what); this.kind = kind; }
}

/** An exception of the instruction: `vector` 'undefined', 'svc', 'prefetch' or 'data'; `status` and `address` a fault's
 *  (DFSR and DFAR, IFSR and IFAR); `wrong`: worth a message of the run (an SVC is not). */
export class Fault extends Error {
  constructor(vector, message, { status = 0, address = 0, wrong = true } = {}) {
    super(message);
    Object.assign(this, { vector, status, address, wrong });
  }
}

export const unsupported = (what) => new Stop('unsupported', what);
export const unpredictable = (what) => new Stop('unpredictable', what);
export const undefinedInstruction = (what) => new Fault('undefined', `undefined instruction: ${what}`);

// the fault status codes (the short-descriptor format's, B3.13.3)
export const FS_ALIGNMENT = 0b00001, FS_DEBUG = 0b00010, FS_EXTERNAL = 0b01000;
