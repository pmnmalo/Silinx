// The designs of test/standards/*.txt (#11957): small ones of our own, each for one rule of a language's standard. A
// design's text is after a line "--# id | clause | legal, illegal or runtime | the rule", and what Silinx says of it after
// it, a line each: "--> check …" (Check Syntax's errors and warnings, by line), "--> sim …" (the simulation's messages and
// what it prints) and "--> synth …" (the errors of the synthesis's front end; "--> synth taken": none), a warning of these two only when
// Check Syntax has not given the same. Yosys and what follows it are not run. A design that Silinx does wrong today
// has its issue at the end of its first line, "| known #N", and after it only what is right: a legal one's values, as the
// judge gives them, or nothing for one the judge has no value of; an illegal one, nothing.
import fs from 'node:fs';
import { simulate } from '../../core/compile.js';
import { hdlCheck } from '../../core/hdl-check.js';
import { flowFrontEnd } from '../../core/synth-front.js';
import { loadInterfaces } from '../../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();

/** The languages: the file of each, its source's path and what a source of it has more. */
export const LANGUAGES = {
  'vhdl-93': { path: 't.vhd', lang: 'vhdl' },
  'vhdl-2008': { path: 't.vhd', lang: 'vhdl', vhdl2008: true },
  verilog: { path: 't.v', lang: 'verilog' },
  systemverilog: { path: 't.sv', lang: 'verilog' },
};

/** The designs of a language's file: [{ id, clause, kind, rule, text, said: [line], known: its issue or null }]. */
export function designsOf(language) {
  const all = fs.readFileSync(new URL(`${language}.txt`, import.meta.url), 'utf8').split(/^--# /m).slice(1);
  return all.map((part) => {
    const [head, ...lines] = part.trimEnd().split('\n'), [id, clause, kind, rule, mark] = head.split(' | ');
    const said = lines.filter((l) => l.startsWith('--> ')).map((l) => l.slice(4));
    return { id, clause, kind, rule, text: `${lines.filter((l) => !l.startsWith('--> ')).join('\n')}\n`, said, known: mark?.replace('known ', '') ?? null };
  });
}

/** Whether what Silinx says of a design (saidOf's lines) refuses it. */
export const refused = (said) => said.some((l) => /^(check error|sim refused|sim error|synth (?!taken|warning))/.test(l));

/** Whether a known design is right now, by what Silinx says of it: an illegal one refused, a legal one taken with its values. */
export function rightNow(d, said) {
  if (d.kind !== 'legal') return refused(said);
  return !refused(said) && (!d.said.length || d.said.join('\n') === said.filter((l) => /^sim (note|print) /.test(l)).join('\n'));
}

const once = (list) => [...new Set(list)];

/** What Silinx says of a design, in the file's form; synthesis: whether its front end is asked too. */
export function saidOf(language, text, { synthesis = true } = {}) {
  const src = [{ ...LANGUAGES[language], text }], path = src[0].path;
  const [, entity, module] = [...text.matchAll(/^\s*(?:entity\s+(\w+)\s+is\b|module\s+(\w+))/gim)].at(-1) ?? [], top = entity ?? module;
  const said = once(hdlCheck({ path, sources: src }).diags.map((d) => `check ${d.severity} ${d.line}: ${d.message}`));
  if (!top || said.some((l) => l.startsWith('check error'))) return said;
  const r = simulate(src, top, { until: 1e7 });
  said.push(...once((r.errors ?? []).filter((d) => d.severity === 'error').map((d) => `sim refused ${d.line}: ${d.message}`)));
  // (their warnings, those that Check Syntax has not given)
  const more = (flow, list) => { const own = said.map((l) => l.replace(/^\w+ /, '')); said.push(...once(list).filter((w) => !own.includes(w)).map((w) => `${flow} ${w}`)); };
  more('sim', [...(r.errors ?? []), ...(r.design?.diags ?? [])].filter((d) => d.severity !== 'error').map((d) => `${d.severity} ${d.line}: ${d.message}`));
  said.push(...(r.sim?.log ?? []).filter((l) => !/^simulation (finished|stopped)/i.test(l.text)).map((l) => `sim ${l.kind} ${l.text}`.replace(/\n/g, '\\n').trimEnd()));
  if (synthesis) {
    const { errors, warnings } = flowFrontEnd(src, top);
    more('synth', warnings.map((w) => `warning ${w.replace(/^"[^"]*" line (\d+): /, '$1: ')}`));
    said.push(...(errors.length ? once(errors).map((e) => `synth ${e}`) : ['synth taken']));
  }
  return said;
}
