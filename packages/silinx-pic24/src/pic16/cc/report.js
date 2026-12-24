// silinx-pic24/pic16-cc - what the compiler says (#10325): its errors and its warnings, each with its file and its line, once.

/** Thrown where a construct cannot go on; the parser takes it up at the next statement. */
export class CompileError extends Error {
  constructor(at, text) { super(text); this.at = at; }
}

/** Thrown where a source is read no further: its #includes or its macros have no end in sight. */
export class EndError extends CompileError {}
/** Whether e is the stack's end, by the browsers' names: a RangeError, Firefox's InternalError. */
export const isTooDeep = (e) => e instanceof RangeError || e?.name === 'InternalError';

export class Report {
  constructor() { this.errors = []; this.warnings = []; this.seen = new Set(); this.where = () => null; }   // (where: the token being read, or the function)
  add(list, at, text) {
    const file = at?.file ?? null, line = at?.line ?? null, key = `${file}:${line}:${text}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    list.push({ file, line, text });
  }
  error(at, text) { this.add(this.errors, at, text); }
  warning(at, text) { this.add(this.warnings, at, text); }
}
