// Silinx - a QEMU's monitor (#5501), QMP on the process's own pipes (qemu.org's interop/qmp-spec): one JSON message a line,
// its greeting, the capabilities' negotiation, then commands answered by their id, and events. A monitor has the rights of
// the user who runs QEMU, so it is never on a port. What it says is checked as any program's: a line that is no message,
// or one without end, ends the connection.

// (a message at most: QEMU's answers to what is asked here are a few hundred bytes)
const MAX_LINE = 1 << 20;

export class Qmp {
  /** out: what QEMU writes (its stdout), into: what it reads (its stdin); onEvent({ event, data }); timeoutMs: an answer's. */
  constructor(out, into, { onEvent = () => {}, timeoutMs = 5000 } = {}) {
    this.into = into;
    this.onEvent = onEvent;
    this.timeoutMs = timeoutMs;
    this.waiting = new Map();   // id -> { ok, fail, timer }
    this.next = 0;
    this.failed = null;
    this.version = null;
    this.greeting = new Promise((ok, fail) => { this.waiting.set('greeting', { ok, fail }); });
    this.greeting.catch(() => { /* (said by whoever waits for it) */ });
    let text = '';
    out.setEncoding('utf8');
    out.on('data', d => {
      if (this.failed) return;
      text += d;
      for (let i; !this.failed && (i = text.indexOf('\n')) >= 0;) { const line = text.slice(0, i).trim(); text = text.slice(i + 1); if (line) this.line(line); }
      if (text.length > MAX_LINE) this.fail(new Error('QEMU\'s monitor sent a message without end'));
    });
    out.on('end', () => this.fail(new Error('QEMU\'s monitor closed')));
    out.on('error', e => this.fail(new Error(`QEMU's monitor: ${e.message}`)));
    into.on('error', e => this.fail(new Error(`QEMU's monitor: ${e.message}`)));
  }

  // a message of QEMU's
  line(line) {
    let m;
    try { m = JSON.parse(line); } catch { /* no JSON */ }
    if (!m || typeof m !== 'object') { this.fail(new Error(`QEMU's monitor sent what is no message: ${line.slice(0, 80)}`)); return; }
    if (m.QMP) { this.settle('greeting', w => w.ok(m.QMP)); return; }
    if (typeof m.event === 'string') { this.onEvent({ event: m.event, data: m.data ?? {} }); return; }
    this.settle(m.id, w => (m.error ? w.fail(new Error(`QEMU refused ${w.command}: ${String(m.error.desc ?? m.error.class)}`)) : w.ok(m.return)));
  }

  settle(id, fn) {
    const w = this.waiting.get(id);
    if (!w) return;
    this.waiting.delete(id);
    clearTimeout(w.timer);
    fn(w);
  }

  /** The connection over: what waits for an answer fails with `e`. */
  fail(e) {
    if (this.failed) return;
    this.failed = e;
    for (const id of [...this.waiting.keys()]) this.settle(id, w => w.fail(e));
  }

  /** The greeting read and the capabilities negotiated: the commands are QEMU's from then on. */
  async start() {
    const w = this.waiting.get('greeting');
    if (w) w.timer = setTimeout(() => this.fail(new Error(`QEMU's monitor said nothing in ${this.timeoutMs / 1000} s`)), this.timeoutMs);
    const { qemu } = (await this.greeting).version ?? {};
    this.version = qemu ? `${qemu.major}.${qemu.minor}.${qemu.micro}` : null;
    await this.execute('qmp_capabilities');
  }

  /** A command's answer (its `return`), within the time limit. */
  execute(command, args = null) {
    if (this.failed) return Promise.reject(this.failed);
    const id = ++this.next;
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => this.settle(id, w => w.fail(new Error(`QEMU did not answer ${command} in ${this.timeoutMs / 1000} s`))), this.timeoutMs);
      this.waiting.set(id, { ok, fail, timer, command });
      this.into.write(`${JSON.stringify({ execute: command, ...(args ? { arguments: args } : {}), id })}\n`);
    });
  }
}
