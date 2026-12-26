// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Check for a Chip (#11127): a module's command in the Design pane, loaded on its first use. Check Syntax first, then what an
// FPGA gives the design and a chip does not (core/chip-checks.js, as the MCP's check_chip): its messages in the console and
// its Errors / Warnings tabs.
import { chipCheck } from '/core/chip-checks.js';
import { diagLocation } from '/core/message.js';
import { inView } from './design.js';
import { drawnMessage, sevWord } from './diaghelp.js';
import { appText, setDiagnostics, showProblems, startRun, uiLog } from './console.js';
import { t } from './i18n.js';
import { checkSyntax } from './processes.js';
import { designState } from './state-design.js';
import { topSources } from './top-sources.js';

const PROCESS = 'Check for a Chip';

export async function checkForChip(mod) {
  if (!await checkSyntax(mod, false, { hierarchy: true })) return null;
  const R = startRun({ process: PROCESS, source: 'check', of: ` of ${mod}` });
  try {
    const srcs = topSources(designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, false)), mod);
    const r = chipCheck(srcs, mod);
    const diags = r.diags.map(d => ({ ...d, draw: () => t(d.message) }));
    setDiagnostics(diags);
    for (const d of diags) {
      const line = message => `${sevWord(d)}:${d.tool} - "${d.file}" Line ${d.line}: ${message}`;
      R.log(line(d.message), d.severity === 'error' ? 'err' : 'warn', { diag: false, location: diagLocation(d), draw: () => line(drawnMessage(d)) });
    }
    for (const n of r.notes) R.log(n, 'info', { diag: false, draw: appText });
    showProblems(diags);
    const ne = diags.filter(d => d.severity === 'error').length, nw = diags.length - ne;
    if (r.ok) R.log(`\nProcess "${PROCESS}" completed successfully${nw ? ` with ${nw} warning(s)` : ''}`, 'ok');
    else R.log(`\nProcess "${PROCESS}" failed (${ne} error(s), ${nw} warning(s))`, 'err', { diag: false });
    return r;
  } catch (e) { uiLog(`ERROR: ${e.message}`, 'err'); return null; }
}
