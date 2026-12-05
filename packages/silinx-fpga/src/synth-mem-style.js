// Silinx toolchain - a memory's rom_style or ram_style (#7065): the front end writes the source's on the memory's declaration
// (`(* ram_style = "block" *) logic [7:0] m [0:255];`), which Yosys's memory mapping reads: "block", "distributed" (LUT RAM),
// "logic" or "registers". A style the device cannot build (distributed RAM on an iCE40 or a GW5A, a block RAM read with no
// clock) fails Yosys's run with no mapping for that memory: it is synthesized again with no style, as Yosys chooses, said.
//
//   const synth = memoryStyled(synthesizeVerilog);   // the same signature and result, its warnings the styles left out

const NO_MAPPING = /^ERROR: no valid mapping found for memory \\?(\S+)/;
const STYLES = /\(\* (rom_style|ram_style) = "([^"]*)" \*\) /g;
const STYLED = /\(\* (?:rom_style|ram_style) = /;
const esc = s => s.replace(/[^\w$]/g, c => `\\${c}`);

/** The memory `name`'s declaration in `text` without its styles: { text, styles: [[attribute, value]] }, or null. */
export function withoutStyle(text, name) {
  const decl = new RegExp(`\\]\\s*\\\\?${esc(name)}\\s*\\[`);
  const lines = text.split('\n');
  const k = lines.findIndex(l => STYLED.test(l) && decl.test(l));
  if (k < 0) return null;
  const styles = [...lines[k].matchAll(STYLES)].map(m => [m[1], m[2]]);
  lines[k] = lines[k].replace(STYLES, '');
  return { text: lines.join('\n'), styles };
}

const said1 = (name, styles, why) => `the memory ${name}: its ${styles.map(([a, v]) => `${a} "${v}"`).join(', ')} cannot be built on this device (${why}): synthesized as Yosys chooses`;

/** A synthesis (synthesizeVerilog's signature) whose memories with a style the device cannot build are synthesized again
 *  without it: its warnings say which. lutram: false, a device with no distributed RAM in its flow (the GW5A's: Yosys maps
 *  one asked for all the same), its memories' "distributed" left out first. */
export function memoryStyled(synth, { lutram = true } = {}) {
  return async (input, opts = {}) => {
    let text = input.text;
    const said = [];
    if (!lutram) {
      for (const l of text.split('\n')) {
        const name = /ram_style = "distributed"/.test(l) && /\]\s*\\?(\S+)\s*\[[^\]]*\];\s*$/.exec(l)?.[1];
        const next = name && withoutStyle(text, name);
        if (next) { said.push(said1(name, next.styles, 'no distributed RAM')); text = next.text; }
      }
    }
    for (;;) {
      let failed = null;
      const onLine = l => { const m = NO_MAPPING.exec(l); if (m) failed = m[1]; else opts.onLine?.(l); };
      try {
        const r = await synth({ ...input, text }, { ...opts, onLine });
        return said.length ? { ...r, warnings: [...said, ...(r.warnings || [])] } : r;
      } catch (e) {
        const name = failed?.slice(failed.indexOf('.') + 1);
        const next = name && withoutStyle(text, name);
        if (!next) throw e;
        said.push(said1(name, next.styles, 'Yosys finds no mapping for it'));
        text = next.text;
      }
    }
  };
}
