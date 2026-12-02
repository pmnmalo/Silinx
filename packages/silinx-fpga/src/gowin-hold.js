// Silinx toolchain - nextpnr-himbaechel-gowin's false hold checks (#6847). Its timing model (gowin_arch_gen.py) adds the dual-port
// block RAM's port B address checks (clkb_adb) to the SPX9 variant, once for each dual-port variant: four times over (nextpnr's
// issue #1803, its `sp` for `dp`; fixed upstream by 538fd34, after YoWASP's last package). A 32/36-bit single-port block RAM (Yosys's
// SP or SPX9) has a port B its packer makes a copy of port A (pack_SP: CLKB its CLK, ADB0..13 its AD0..13), timed by the variant of
// Yosys's type; nextpnr's analysis adds each check's hold and the clock's delay to the requirement, so ADB's is four times the
// hold and the clock's, which a short path fails, while port A's own check, the vendor's same requirement (clk_ad_hold =
// clkb_adb_hold) on the same nets, is met. Such a failure is routed again with --timing-allow-fail and reported in one warning,
// but only when nextpnr shows every violation it counts: it shows the ten worst, and has no other list of them (its JSON report
// none, its SDC's set_false_path no effect), so a violation it does not show could be a real one. A hold violation of any other
// kind, or one not shown, fails the flow, as before. (micro80's light8080 microcode ROM on the GW2AR-18C and the GW5A-25A: 36
// violations, ten shown, so it waits for a YoWASP package with 538fd34.)

/** nextpnr's hold violations in its log (lines): { count, shown: [{ cell, port }] }: the count it gives and the endpoint of each
 *  path it shows (the ten worst), or null when it reports none. */
export function holdViolations(lines) {
  const count = lines.map(l => /^Info: (\d+) Hold\/min time violations/.exec(l)?.[1]).find(Boolean);
  if (!count) return null;
  const shown = lines.map(l => /^Info:\s+hold\s+\S+\s+\S+ Source (\S+)\.([^.\s]+)$/.exec(l)).filter(Boolean).map(m => ({ cell: m[1], port: m[2] }));
  return { count: +count, shown };
}

// a cell's parameter, as Yosys's JSON writes it (a binary string) or a number
const param = v => (typeof v === 'string' && /^[01]+$/.test(v) ? parseInt(v, 2) : Number(v));

/** The false hold checks of a failed run (its log's lines, Yosys's netlist and its top): { count, rams: { cell: [ADB pins] } } when
 *  nextpnr shows every violation it counts and each ends at an ADB pin of a 32/36-bit SP or SPX9, else null. */
export function falseHolds(lines, netlistText, top) {
  const v = holdViolations(lines);
  if (!v?.shown.length || v.count > v.shown.length) return null;
  const mods = JSON.parse(netlistText).modules || {};
  const cells = (mods[top] || Object.values(mods).find(m => m.attributes?.top) || {}).cells || {};
  const rams = {};
  for (const { cell, port } of v.shown) {
    const c = cells[cell];
    if (!c || !/^SP(X9)?$/.test(c.type) || ![32, 36].includes(param(c.parameters?.BIT_WIDTH)) || !/^ADB\d+$/.test(port)) return null;
    const pins = rams[cell] ||= [];
    if (!pins.includes(port)) pins.push(port);
  }
  for (const pins of Object.values(rams)) pins.sort((a, b) => a.slice(3) - b.slice(3));
  return { count: v.count, rams };
}

/** The warning of false hold checks (falseHolds'). */
export const falseHoldsWarning = ({ count, rams }) => `${count} hold check(s) of nextpnr not met, on port B's address of the block RAM `
  + `${Object.entries(rams).map(([cell, pins]) => `${cell} (${pins.join(', ')})`).join(', ')}: a copy of its port A, whose own checks `
  + 'on the same nets are met; nextpnr times a 32/36-bit single-port block RAM\'s port B four times over (nextpnr\'s issue #1803, fixed '
  + 'after its last YoWASP package): routed regardless';
