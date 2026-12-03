// Silinx toolchain - gowin_pack's GW5A DSPs (#7041), ported from Apicula's gowin_pack.py (YosysHQ/apicula, MIT, Copyright (c) 2019
// Pepijn de Vos): MULT12X12 (set_mult12x12_attrs: one of the macro's two 12x12 multipliers), MULTALU27X18 (set_multalu27x18_attrs,
// a MULT27X36's halves too) and MULTADDALU12X12 (set_multaddalu12x12_attrs), their attributes in the GW5A's table 5A_DSP
// (attrids.js dsp5a); a parameter its table has no attribute for refused, as gowin_pack refuses it.
import { ATTRIDS } from './attrids.js';
import { addAttrVal } from './chipdb.js';

/** The GW5A's DSP primitives. */
export const GW5A_DSPS = new Set(['MULT12X12', 'MULTALU27X18', 'MULTADDALU12X12']);

const has = v => v in ATTRIDS.dsp5a.vals;
const upper = o => { for (const [k, v] of Object.entries(o)) if (typeof v === 'string') o[k] = v.toUpperCase(); };
const unknown = (typ, parm) => { throw new Error(`gowin_pack: Unknown ${parm} parameter for ${typ}.`); };
// (what the three set first: the second multiplier's shift, the clock enables' muxes)
const COMMON = { UNK_192: 'UNK_23', CE0_MUX: 'CE0_IN', CE1_MUX: 'CE1_IN' };

// a PRE_LOAD's 48 bits, its last 48 (more than 58) or repeated
function preload(a, val) {
  let p = String(val);
  p = p.length > 58 ? p.slice(-48) : p.repeat(Math.floor(48 / p.length));
  [...p].reverse().forEach((bit, n) => { a[`PRELOAD_BIT_${n}`] = bit; });
}

function mult12x12(typ, params, attrs, a, idx) {
  upper(attrs);
  Object.assign(a, COMMON);
  if (idx) a.MULT12_1_EN = 'TRUE';
  else { a.MULT12X12_EN = 'TRUE'; a.ALU_OP0_MUX = 'MULT0'; }
  for (let [parm, val] of Object.entries(params)) {
    if (['AREG_CLK', 'BREG_CLK', 'PREG_CLK', 'AREG_CE', 'BREG_CE', 'PREG_CE', 'AREG_RESET', 'BREG_RESET', 'PREG_RESET', 'OREG_CLK', 'OREG_CE', 'OREG_RESET'].includes(parm)) {
      parm = parm[0] + idx + parm.slice(1);
      if (has(val)) a[parm] = val;
    } else if (!(parm in ATTRIDS.dsp5a.ids)) unknown(typ, parm);
    else if (has(val)) a[parm] = val;
  }
}

// the MULT27X36's halves' fixed parameters (its main and aux MULTALU27X18)
const R = (p, clk = 'BYPASS') => ({ [`${p}_CLK`]: clk, [`${p}_CE`]: 'CE0', [`${p}_RESET`]: 'RESET0' });
const MULT27X36 = { ...R('C_IREG'), ...R('C_PREG'), ...R('ADDSUB0_IREG'), ...R('ADDSUB1_IREG'), ...R('CSEL_IREG'), ...R('CASISEL_IREG'), ...R('ACCSEL_IREG'),
  ...R('ADDSUB0_PREG'), ...R('ADDSUB1_PREG'), ...R('CSEL_PREG'), ...R('CASISEL_PREG'), ...R('ACCSEL_PREG'), FB_PREG_EN: 'FALSE', SOA_PREG_EN: 'FALSE',
  PRE_LOAD: '0', DYN_A_SEL: 'FALSE', A_SEL: '0', DYN_ADD_SUB_0: 'FALSE', ADD_SUB_0: '0', DYN_ADD_SUB_1: 'FALSE', ADD_SUB_1: '0', DYN_C_SEL: 'FALSE',
  C_SEL: '0', DYN_CASI_SEL: 'FALSE', CASI_SEL: '0', MULT12X12_EN: 'FALSE' };

// the parameters both ALUs read alike: the output, cascade and accumulator selects, PRE_LOAD; false: not one of them
function aluParm(a, parm, val) {
  const or = v => (has(v) ? v : 'UNKNOWN');
  if (['OREG_CLK', 'OREG_CE', 'OREG_RESET'].includes(parm)) { a[`${parm[0]}0${parm.slice(1)}`] = or(val); a[`${parm[0]}1${parm.slice(1)}`] = or(val); }
  else if (parm.startsWith('DYN_CASI_SEL')) { a[parm] = val; if (val === 'TRUE') a.CASISEL_PAD = 'INV'; }
  else if (parm.startsWith('ACCSEL')) { a[`ACCSEL_0${parm.slice(6)}`] = or(val); a[`ACCSEL_1${parm.slice(6)}`] = or(val); }
  else if (parm === 'PRE_LOAD') preload(a, val);
  else return false;
  return true;
}

function multalu27x18(typ, params, attrs, a) {
  upper(attrs);
  Object.assign(a, COMMON, { ALU_OP0_MUX: 'MULT0', ALU: 'ENABLE', UNK_CLK_191: 'CLK0' });
  if ('USE_CASCADE_OUT' in attrs) a.CASO = 'ENABLE';
  let extra = {};
  if ('MULT27X36_MAIN' in attrs || 'MULT27X36_AUX' in attrs) {
    extra = { ...MULT27X36 };
    if ('MULT27X36_MAIN' in attrs) a.MULT27X36 = 'ENABLE';
    else extra.CASI_SEL = '1';
  }
  const or = v => (has(v) ? v : 'UNKNOWN');
  for (const [parm, val] of [...Object.entries(params), ...Object.entries(extra)]) {
    if (aluParm(a, parm, val)) continue;
    if (['AREG_CLK', 'AREG_CE', 'AREG_RESET', 'BREG_CLK', 'BREG_CE', 'BREG_RESET'].includes(parm)) a[`${parm[0]}0${parm.slice(1)}`] = or(val);
    else if (['DREG_CLK', 'DREG_CE', 'DREG_RESET'].includes(parm)) { a[`A1${parm.slice(1)}`] = or(val); a[`B1${parm.slice(1)}`] = or(val); }
    else if (parm.startsWith('PREG')) a[`P0${parm.slice(1)}`] = or(val);
    else if (!(parm in ATTRIDS.dsp5a.ids)) unknown(typ, parm);
    else if (has(val)) a[parm] = val;
  }
}

function multaddalu12x12(typ, params, attrs, a) {
  upper(attrs);
  Object.assign(a, COMMON, { MULT12_1_EN: 'TRUE', MULT12X12_EN: 'TRUE', ALU_OP0_MUX: 'MULT0', ALU: 'ENABLE', UNK_CLK_191: 'CLK0' });
  if ('USE_CASCADE_OUT' in attrs) a.CASO = 'ENABLE';
  for (const [parm, val] of Object.entries(params)) {
    if (aluParm(a, parm, val)) continue;
    if (parm.startsWith('PREG')) { if (has(val)) a[`P${parm[4]}REG${parm.slice(5)}`] = val; }
    else if (!(parm in ATTRIDS.dsp5a.ids)) unknown(typ, parm);
    else if (has(val)) a[parm] = val;
  }
}

/** set_dsp_attrs for a GW5A DSP primitive: its attribute codes in the table 5A_DSP; num its bel's (its macro, then its index). */
export function gw5aDspAttrs(db, typ, params, num, attrs) {
  const a = {}, idx = Number(num[1]);
  if (typ === 'MULT12X12') mult12x12(typ, params, attrs, a, idx);
  else if (typ === 'MULTALU27X18') multalu27x18(typ, params, attrs, a);
  else if (typ === 'MULTADDALU12X12') multaddalu12x12(typ, params, attrs, a);
  const fin = new Set();
  for (const [attr, v] of Object.entries(a)) {
    if (!(attr in ATTRIDS.dsp5a.ids) || (typeof v === 'string' && !has(v))) throw new Error(`gowin_pack: no code for the GW5A DSP's ${attr}=${v}`);
    addAttrVal(db, '5A_DSP', fin, ATTRIDS.dsp5a.ids[attr], typeof v === 'string' ? ATTRIDS.dsp5a.vals[v] : v);
  }
  return fin;
}
