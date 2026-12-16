// The project's design sources in VHDL and Verilog, as the design state holds them: the Test Bench Wizard's and the truth
// table's (a module's truth table from its HDL). A module of its own (#8698: out of tbwizard.js), so that the wizard loads
// on first use, not at start-up.
import { designState } from './state-design.js';

export const designSources = () => designState.sources.filter(s => s.role === 'design' && (s.lang === 'vhdl' || s.lang === 'verilog'));
