// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A KiCad pin's name as text: a module of its own (#9236), which the circuits' check and HDL read as the app starts
// (core/circuit-kicad-hdl.js), KiCad's symbol reader (core/kicad-sym.js) only when a library is. Isomorphic module.

/** A pin's name as text: KiCad's '~' is no name; '~{RST}' is RST overlined (active low: `low`); 'V_{SS}' is VSS, its
 *  subscript (#9236: the CD4033B's; a superscript too) on the line. */
export function pinText(name) {
  const s = String(name ?? '');
  if (s === '~') return { text: '', low: false };
  const m = /^~\{(.*)\}$/.exec(s);
  const line = (x) => x.replace(/[_^]\{([^{}]*)\}/g, '$1');
  return m ? { text: line(m[1]), low: true } : { text: line(s), low: false };
}
