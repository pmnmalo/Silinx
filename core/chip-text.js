// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The flat Verilog of a checked design (core/synth-verilog.js) as a Tiny Tapeout project has it (#11129): simulated there by
// Icarus, in whose simulation an `always @*` runs only when a signal it reads changes. Two things would stay unknown in it for ever:
// - logic that reads a register reset to its initial value, which never changes: the registers' initial values are left out, as
//   a chip has none (Check for a Chip has seen that the reset sets every register that needs one; in a project whose reset was not
//   checked, #11192, the simulation then shows one it does not set as unknown);
// - what is given a constant: its `always @*` becomes an always_comb, which runs at the start too.
// Neither changes what is synthesized.
//
//   chipText(text) = text
const NAME = String.raw`(?:\\\S+ |[A-Za-z_][\w$]*)`, LITERAL = /\$(?:un)?signed|\d*'s?[bodh][0-9a-fxz_]+|\b\d+\b/gi;
const names = s => s.match(/\\\S+ |[A-Za-z_][\w$]*/g) ?? [];

export function chipText(text) {
  // what is assigned: the names on the left of a statement of its own
  const written = new Set();
  for (const [, to] of text.matchAll(/^ {4,}((?:\\\S+ |[\w$[\]{}:+\-, ])+?) *<?= /gm)) names(to).forEach(n => written.add(n.trim()));
  const constants = new Set([...text.matchAll(new RegExp(String.raw`^ {2}wire (?:signed )?(?:\[\d+:0\] )?(${NAME}) = ([^;]*);$`, 'gm'))].filter(m => !names(m[2].replace(LITERAL, '')).length).map(m => m[1].trim()));
  const declared = text.replace(new RegExp(String.raw`^( {2}(?:output )?logic (?:signed )?(?:\[\d+:0\] )?)(${NAME}) = ([^;{]*?)([;,]?)$`, 'gm'), (all, head, name, value, end) => {
    if (written.has(name.trim())) return `${head}${name.startsWith('\\') ? name : name.trimEnd()}${end}`;
    constants.add(name.trim());
    return all;
  });
  const isConstant = value => names(value.replace(LITERAL, '')).every(n => constants.has(n.trim()));
  const statement = new RegExp(String.raw`^( {4}${NAME}(?:\[[\d:]+\])? *)<?= (.*);$`);
  return declared.replace(/^ {2}always @\*( begin\n)((?: {4}\S.*;\n)+)( {2}end)$/gm, (all, begin, body, end) => {
    const parts = body.trimEnd().split('\n').map(l => statement.exec(l));
    return parts.every(m => m && isConstant(m[2])) ? `  always_comb${begin}${parts.map(m => `${m[1].trimEnd()}${/\\\S+$/.test(m[1].trimEnd()) ? ' ' : ''} = ${m[2]};\n`).join('')}${end}` : all;
  });
}

/** A name, a path or a message as a project's README quotes it: one line, its characters as they are, no Markdown nor HTML of its own. */
export const code = s => `\`${String(s).replace(/[\x00-\x1f\x7f]+/g, ' ').replaceAll('`', '\'')}\``;
