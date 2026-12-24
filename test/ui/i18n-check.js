// Helpers of the language test: visible UI text of the page, English vs Portuguese.

/** Installs window.__uiTexts(root): the visible text nodes and title / placeholder attributes
 *  that the i18n module translates (the same parts it leaves alone are skipped). */
export const TEXTS = `window.__uiTexts = (root = document.body) => {
  const SKIP = '.cm-editor, .console-page, pre, code, textarea, [data-no-i18n], #hier .lbl, svg, .sch-svg, .xl-hover-tip, script, style, .toasts';
  const out = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    { acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) {
      const t = n.nodeValue.trim();
      const p = n.parentElement;
      if (t && (p.tagName === 'OPTION' || p.getClientRects().length)) out.push(t);
    } else for (const a of ['title', 'placeholder']) if (n.hasAttribute(a) && n.getAttribute(a).trim()) out.push('@' + n.getAttribute(a).trim());
  }
  return out;
};`;

// Text that is the same in both languages: names, codes, units, product names, file names…
const SAME = [
  /^[^A-Za-z]*$/,                                  // numbers, symbols
  /^@?[^a-z]*$/,                                   // ALL CAPS codes (VHDL, LVCMOS33, XC3S250E, CP132…)
  /^@?(Silinx|ISE|ISim|iMPACT|XST|VHDL|Verilog|SystemVerilog|Spartan|Virtex|Artix|Kintex|Zynq|iCE40|Gowin|GateMate|MachXO2|MachXO3|CrossLink-NX|Certus-NX|Digilent|TUL|Terasic|RealDigital|Intel|Quartus|MAX|Cyclone|Basys|Nexys|Xilinx|GitHub|Docker|SSH|Claude|Anthropic|Pedro|AMD|Pmod|JTAG|CCLK|OK|UCF|HDL|RTL|ASM|Ln|Col|xise|VCD|PNG|SVG|PDF|Petri)\b/,
  /^@?[\w.-]+(\/[\w.-]+)*\.(vhdl?|v|sv|ucf|pcf|xdc|lpf|cst|json|zip|xise|sch|mem|c|cpp|h|ino|py|s|asm\.json|sch\.json)$/i,   // file names, and paths (a module row's tip, #7619)
  /^@?(src|sim|constraints)\/?$/,
  /^@?xc\d|^@?xc[a-z0-9]+|^@?ice40[a-z0-9]+/i,     // part names
  /^@?(github\.com|https?:)/,
  /^@?(~?\/|[A-Za-z]:[\\/])\S+( \([^()]*\))?$/,  // a path alone (a tool found: /opt/…/openFPGALoader (1.2.0), C:\…), #6994
  /^@?Ctrl\+|^@?F\d+$|^@?(Ctrl|Cmd|Shift|Alt)\b|^@?(Del|Esc)$/,   // shortcuts (keys)
  /^@?-?\d/,                                       // speed grades, versions
  /^@?(MHz|kHz|Hz|ns|us|ms|ps|fs)$/,
  /^@?(English|Português)$/,
  /^@?<workspace>/,
  /^@?(Default\.wcfg)$/,
  /^@?Interface$/,                                 // the same word in Portuguese
  /^@?Buffers( \(\d+\))?$/,                         // the same word in Portuguese (the palette's category, #1987)
];
export const isSame = (s) => SAME.some((re) => re.test(s));

/** English texts that stayed the same in Portuguese (by position; both lists from __uiTexts). */
export function untranslated(en, pt, extraSame = []) {
  const out = [];
  if (en.length === pt.length) {
    en.forEach((e, i) => { if (e === pt[i] && /[A-Za-z]{2}/.test(e) && !isSame(e) && !extraSame.some((re) => re.test(e))) out.push(e); });
  } else {
    const p = new Set(pt);
    for (const e of new Set(en)) if (p.has(e) && /[A-Za-z]{2}/.test(e) && !isSame(e) && !extraSame.some((re) => re.test(e))) out.push(e);
  }
  return [...new Set(out)];
}
