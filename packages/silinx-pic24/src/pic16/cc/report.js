// silinx-pic24/pic16-cc - what the compiler says (#10325): its errors and its warnings, each with its file and its line, once.

/** Thrown where a construct cannot go on; the parser takes it up at the next statement. */
export class CompileError extends Error {
  constructor(at, text) { super(text); this.at = at; }
}

export class Report {
  constructor() { this.errors = []; this.warnings = []; this.seen = new Set(); }
  add(list, at, text) {
    const file = at?.file ?? null, line = at?.line ?? null, key = `${file}:${line}:${text}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    list.push({ file, line, text });
  }
  error(at, text) { this.add(this.errors, at, text); }
  warning(at, text) { this.add(this.warnings, at, text); }
}
