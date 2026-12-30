// The top of a project whose board changed (Design Properties, #3710): the board's clock, its buttons', switches' and
// LEDs' levels and its display's digit enables' level written as the defaults of the top's generics CLK_HZ, BTN_LOW,
// SW_LOW, LED_LOW (#8481) and AN_LOW (#3884; core/board-generics.js, as the server's New Project and the MCP server's set_design_properties
// write them), the console told.
// The steps are core/design-target.js's, on the page's store (#11713).
import { topForBoardText } from '/core/board-generics.js';

/** pj: the project; board: its board (projectBoard(), with its resources); log: the console's. True when written. */
export async function boardTop(pj, board, log) {
  if (!board || !pj.top) return false;
  const [T, { pageStore }] = [await import('/core/design-target.js'), await import('./page-store.js')], P = pageStore();
  const gates = await boardClock(P, pj, board, log) || await boardGates(T, P, pj, board, log);
  const top = await T.genericsOfProject(P, pj.name, board);
  if (!top) return gates;
  log(topForBoardText(top, board.name), 'info');
  return true;
}

// (vga-fpga: its pixels' clock made by the board's PLL, or the board's own again, #10609) true when written
async function boardClock(P, pj, board, log) {
  if (!(pj.files || []).some((f) => /(^|\/)vga\.vhd$/i.test(f.path))) return false;
  const lines = await (await import('/core/example-clock.js')).clockOfProject(P, pj.name, board);
  for (const l of lines) log(l, 'info');
  return lines.length > 0;
}

// (gates-fpga, a schematic with no generic: the inverters of its switches and its LEDs drawn or taken away, its test bench and its stimuli
// with it, #9753) true when written
async function boardGates(T, P, pj, board, log) {
  const g = await T.gatesOfProject(P, pj.name, board, { drawings: /(^|\/)gates\.sch\.json$/i });
  if (!g) return false;
  // (on the project open now: `pj` may be the copy of before Design Properties' reload)
  if (g.stimuli) (await import('./app.js')).S.project.stimuli = g.stimuli;
  for (const l of (await import('/core/example-levels.js')).gatesForBoardLines(g, board.name)) log(l, 'info');
  return true;
}
