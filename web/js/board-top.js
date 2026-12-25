// The top of a project whose board changed (Design Properties, #3710): the board's clock, its buttons', switches' and
// LEDs' levels and its display's digit enables' level written as the defaults of the top's generics CLK_HZ, BTN_LOW,
// SW_LOW, LED_LOW (#8481) and AN_LOW (#3884; core/board-generics.js, as the server's New Project and the MCP server's set_design_properties
// write them), the console told.
import { api } from './api.js';
import { topForBoard, topForBoardText } from '/core/board-generics.js';

/** pj: the project; board: its board (projectBoard(), with its resources); log: the console's. True when written. */
export async function boardTop(pj, board, log) {
  if (!board || !pj.top) return false;
  const gates = await boardClock(pj, board, log) || await boardGates(pj, board, log);
  const sources = [];
  for (const f of pj.files || []) {
    if (f.role === 'sim' || !/^(vhdl|verilog)$/.test(f.lang)) continue;
    try { sources.push({ path: f.path, lang: f.lang, text: await api.readFile(pj.name, f.path) }); } catch { /* missing: skipped */ }
  }
  const top = topForBoard(sources, pj.top, board);
  if (!top) return gates;
  await api.writeFile(pj.name, top.path, top.text);
  log(topForBoardText(top, board.name), 'info');
  return true;
}

// (vga-fpga: its pixels' clock made by the board's PLL, or the board's own again, #10609) true when written
async function boardClock(pj, board, log) {
  if (!(pj.files || []).some((f) => /(^|\/)vga\.vhd$/i.test(f.path))) return false;
  const [{ clockOfProject }, { pageStore }] = [await import('/core/example-clock.js'), await import('./page-store.js')];
  const lines = await clockOfProject(pageStore(), pj.name, board);
  for (const l of lines) log(l, 'info');
  return lines.length > 0;
}

// (gates-fpga, a schematic with no generic: the inverters of its switches and its LEDs drawn or taken away, its test bench and its stimuli
// with it, #9753, as the server's boardGates, server/example-levels.js) true when written
async function boardGates(pj, board, log) {
  const { filesState } = await import('./state-files.js');
  const drawings = filesState.fileTree.filter((f) => /(^|\/)gates\.sch\.json$/i.test(f));
  if (!drawings.length) return false;
  const { gatesForBoard, gatesForBoardLines } = await import('/core/example-levels.js');
  const texts = {};
  for (const f of [...drawings, ...(pj.files || []).filter((x) => x.role === 'sim' && x.lang === 'vhdl').map((x) => x.path)]) {
    try { texts[f] = await api.readFile(pj.name, f); } catch { /* missing: skipped */ }
  }
  const g = await gatesForBoard(pj, texts, board);
  if (!g) return false;
  for (const [f, text] of Object.entries(g.files)) await api.writeFile(pj.name, f, text);
  // (on the project open now: `pj` may be the copy of before Design Properties' reload, which saveProjectJson does not save)
  if (g.stimuli) { (await import('./app.js')).S.project.stimuli = g.stimuli; await (await import('./design.js')).saveProjectJson(); }
  for (const l of gatesForBoardLines(g, board.name)) log(l, 'info');
  return true;
}
