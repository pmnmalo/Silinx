// The Design pane's rows of a palette symbol built of others (#4984, #4806): the block an adder, a multiplexer, a
// counter… of a schematic is in its generated HDL (its own entity, marked with what it was drawn as: core/schdoc-hdl.js
// blockMarkOf) is shown as its composition, ADD8 of two ADD4 of four FA1, not as that HDL; each row opens the
// composition at its level (web/js/sch-composition.js), its HDL badge the level's HDL (#5033). An atomic symbol's block
// (a flip-flop's) is no row, as a gate is none.
import { blockMarkOf } from '/core/schdoc.js';
import { composition } from '/core/symlib.js';
import { hdlBadge } from './design-only.js';
import { designState } from './state-design.js';

/** The palette symbol module `info` (moduleInfo's) is the block of: { type, params, comp (null: an atomic symbol), lang },
 *  or null (not a symbol's block). */
export function compositionOf(info) {
  // (an HDL file's, or a drawing's of the bench made in memory, its path the drawing's: no HDL file, #8219)
  const src = info?.file && designState.sources?.find(s => s.path === info.file && (s.view || /\.(vhdl?|v)$/i.test(s.path)));
  const text = src && (src.lang === 'vhdl' || src.lang === 'verilog') ? src.text : null;
  const blk = text ? blockMarkOf(text, info.name) : null;
  return blk ? { ...blk, comp: composition(blk.type, blk.params), lang: info.lang === 'verilog' ? 'verilog' : 'vhdl', noHdl: !/\.(vhdl?|v)$/i.test(info.file) } : null;
}

/**
 * The rows of a composition under `parentUl`: the symbol's own (`instName` - ADD8), then its levels' instances (U1 -
 * ADD4, U0 - FA1 …), each one opening the composition at its level. treeItem: the Design pane's; select: what selecting
 * a row selects (the block's module, as its own row did).
 */
export function compositionRows(parentUl, { blk, instName, path, depth, treeItem, select }) {
  const { comp } = blk;
  const levelOf = name => comp.modules.find(m => m.name === name);
  const sym = { type: blk.type, params: blk.params };
  const open = at => import('./sch-composition.js').then(m => m.openComposition(sym, null, at));
  const hdl = module => import('./sch-composition.js').then(m => m.openCompositionHdl(sym, module, blk.lang));
  const add = (ul, module, label, at, key, d) => {
    const kids = levelOf(module).doc.symbols.filter(s => s.type === 'module');
    const it = treeItem({
      label, meta: '(composition)', ico: 'schematic', key, open: d < 2, module,
      // (its schematic, the base; its HDL generated from it, dashed; none on the bench, which has no target language, #8219)
      badges: [{ text: 'Schematic', base: true, title: 'How it is built, down to the gates (read-only)', open: () => open(at) },
        ...(blk.noHdl ? [] : [{ text: hdlBadge(blk.lang === 'vhdl' ? 'vhdl' : 'verilog'), title: 'Generated from its schematic (read-only)', open: () => hdl(module) }])],
      onSelect: select, onOpen: () => open(at),
    });
    ul.append(it.li);
    if (!kids.length) it.setLeaf();
    for (const s of [...kids].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) add(it.ul, s.params.module, `${s.name} : ${s.params.module}`, [...at, s.name], `${key}/${s.name}`, d + 1);
  };
  add(parentUl, comp.top, instName ? `${instName} : ${comp.symbol}` : comp.symbol, [], `m:${path}`, depth);
}
