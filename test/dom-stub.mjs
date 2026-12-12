// A DOM's stand-in for the unit tests of web/js modules that build elements with dom.js's h() (#8214): an element's
// classes, attributes, children, listeners, text and value; find() its descendants of a class.
/** A DOM element's stand-in: its classes, attributes, children, listeners, text and value. */
export class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.attrs = {}; this.children = []; this.on = {}; this.cls = new Set(); this.value = ''; this.disabled = false; }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { const c = this.cls; return { add: (x) => c.add(x), remove: (x) => c.delete(x), contains: (x) => c.has(x), toggle: (x, f) => { if (f ?? !c.has(x)) c.add(x); else c.delete(x); return c.has(x); } }; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'disabled') this.disabled = true; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(ev, f) { (this.on[ev] ||= []).push(f); }
  fire(ev, props = {}) { for (const f of this.on[ev] ?? []) f({ preventDefault() {}, stopPropagation() {}, button: 0, ...props }); }
  append(...c) { this.children.push(...c); }
  replaceChildren(...c) { this.children = c; }
  get firstChild() { return this.children[0] ?? null; }
  get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(v) { this.children = [String(v)]; }
  blur() { if (globalThis.document.activeElement === this) globalThis.document.activeElement = null; }
  all() { return [this, ...this.children.filter((c) => c instanceof El).flatMap((c) => c.all())]; }
  find(sel) { return this.all().filter((e) => e.cls.has(sel)); }
}

/** document and Node set to the stand-in's. */
export function installDom() {
  globalThis.Node = El;
  globalThis.document = { createElement: (t) => new El(t), createTextNode: (s) => s, activeElement: null };
}
