// The characters of the HDL that Silinx writes (#11978): VHDL-93's are ISO 8859-1's, in a comment too (IEEE 1076-1993, 13.1), and GHDL
// --std=93 stops at another. Those that Silinx's own texts have are written with ASCII's; a person's other text stays as it is.
const ASCII = { '—': '-', '–': '-', '−': '-', '⊕': 'xor', 'Ω': 'ohm', 'Ω': 'ohm', 'μ': 'µ', '→': '->', '≤': '<=', '≥': '>=', '≠': '/=', '…': '...', '’': "'", '‘': "'", '“': '"', '”': '"', '•': '-' };
const OTHERS = new RegExp(`[${Object.keys(ASCII).join('')}]`, 'g');

/** The HDL `code` with them: Σm(1, 3) is `sum of m(1, 3)`, and an overlined name, CLR with its bar, /CLR. */
export const inLatin1 = code => code.replace(/Σm/g, 'sum of m').replace(/[\w\u0305]*\u0305/g, w => `/${w.replaceAll('\u0305', '')}`).replace(OTHERS, ch => ASCII[ch]);
