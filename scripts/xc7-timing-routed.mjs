// The 7-series' timing: nextpnr's routed design timed by AMD Vivado (#9216), the parts of scripts/xc7-timing-vivado.mjs's
// --routed mode. nextpnr's placement is fixed in Vivado as --placement fixes it (#3803), then each net's routing too,
// as nextpnr routed it (its PIPs, Vivado's FIXED_ROUTE), so that Vivado times the very design whose timing nextpnr
// estimated: their two Fmax and critical paths differ only by the two timing models, not by two placements or routings.
//   - routedNetlist: the netlist Vivado is given, nextpnr's own cells (core/xc7-routed.js: what its simulation model is made
//     of), not the synthesis's: nextpnr splits a carry chain and packs it again at other bits, and adds LUTs that pass a
//     signal through; and each LUT's input pins as nextpnr chose them (LOCK_PINS), where its routes end;
//   - routingLines: nextpnr's routes (its --write JSON's ROUTING) as routing.txt, a net's root and its tree's edges by the
//     tile wires nextpnr names (Project X-Ray's, Vivado's names, the tile by its grid point);
//   - ROUTING_TCL, in measure.tcl after place_design: each net's nodes found in Vivado, the net found from its root's site
//     pin, its route set as FIXED_ROUTE (routing.rpt: each net fixed, failed or not found; asked.txt: the nodes asked);
//     ROUTE_TCL: route_design (the nets not fixed: those nextpnr's routing could not give), its fallback;
//   - samePathLines / SAME_PATHS_TCL: nextpnr's critical path of each clock timed by Vivado between the same cells;
//   - routedNumbers: what Vivado did with them; routedTable: the comparison's table.
// Only numbers and Vivado's message lines are kept (never commit Xilinx files).
import { xc7RoutedCells } from '../core/xc7-routed.js';

const topOf = (json) => Object.values(json.modules || {}).find((m) => m.attributes?.top) || Object.values(json.modules || {})[0] || {};

/** nextpnr's routed design (its --write JSON, text or object) as the netlist Vivado times: { text (Yosys's JSON, the cells
 *  nextpnr placed as UNISIM's: the synthesis's, a carry chain as nextpnr packed it, its feed-through LUTs), cells (the names
 *  of those to fix where nextpnr put them), locks: Map(a LUT -> its LOCK_PINS, "I0:A4 I1:A3") }. A LUT RAM's parts (RAMD32,
 *  each a RAM32X1D here, two LUTs in Vivado) are in the netlist, not in cells: Vivado places them. */
export function routedNetlist(routed) {
  const json = typeof routed === 'string' ? JSON.parse(routed) : routed, locks = new Map(), rams = new Set();
  for (const [name, c] of Object.entries(topOf(json).cells || {})) {
    const orig = c.attributes?.X_ORIG_TYPE;
    if (orig === 'RAMD32') rams.add(name);
    if (!/^LUT[1-6]$/.test(orig || '')) continue;
    const pins = Object.entries(c.attributes).flatMap(([k, v]) => { const a = /^X_ORIG_PORT_(A[1-6])$/.exec(k), i = /^\s*(I[0-5])\s*$/.exec(v); return a && i ? [`${i[1]}:${a[1]}`] : []; });
    if (pins.length) locks.set(name, pins.sort().join(' '));
  }
  const text = xc7RoutedCells(JSON.stringify(json));
  return { text, cells: Object.keys(topOf(JSON.parse(text)).cells || {}).filter((n) => !rams.has(n)), locks };
}

/** A nextpnr wire's name ('X10Y123/CLBLL_LL_BQ', or a site's wire 'X10Y123/SLICE_X0Y0.BQ'): { gx, gy, name, site }
 *  (site: { prefix, sx, sy, pin } for a site's wire, a name with a dot; else null), or null. */
export function wireOf(text) {
  const m = /^X(\d+)Y(\d+)\/(.+)$/.exec(String(text || ''));
  if (!m) return null;
  const s = /^([A-Z0-9]+(?:_[A-Z0-9]+)*?)_X(\d+)Y(\d+)\.(.+)$/.exec(m[3]);
  return { gx: +m[1], gy: +m[2], name: m[3], site: s ? { prefix: s[1], sx: +s[2], sy: +s[3], pin: s[4] } : m[3].includes('.') ? { prefix: null } : null };
}

/** A nextpnr PIP ('X10Y123/CLBLL_LOGIC_OUTS5/CLBLL_LL_BQ': its tile's grid point, its downhill wire's name, its uphill
 *  wire's) -> { gx, gy, dst, src }, or null ('': the route's source). */
export function pipOf(text) {
  const m = /^X(\d+)Y(\d+)\/([^/]+)\/([^/]+)$/.exec(String(text || ''));
  return m ? { gx: +m[1], gy: +m[2], dst: m[3], src: m[4] } : null;
}

/** nextpnr's routing of a design (#9216) as ROUTING_TCL reads it (routing.txt): for each net nextpnr routed through the
 *  fabric, "NET\t<name>", its root "R\t<gx>\t<gy>\t<wire>\t<site's gx>\t<gy>\t<site prefix>\t<site x>\t<y>\t<pin>" (the
 *  tile wire its driver's site pin reaches: the site's own wires, inside it, are not routes), its driver "D\t<cell>" (the
 *  net ROUTING_TCL finds at the root's site pin must be this cell's), then an edge a line,
 *  "E\t<gx>\t<gy>\t<wire>\t<PIP's gx>\t<gy>\t<uphill wire>" (a tile wire and the one its PIP leaves, in the PIP's tile).
 *  Left out, and counted in `left`: a net with no route through the fabric (inside a site, or not routed: none), a
 *  constant's net (GND_WIRE, VCC_WIRE: Vivado's tie-offs, its <const0> and <const1>: const), one that leaves a site and
 *  enters the fabric again (a LUT's or a flip-flop's route-through, which Vivado routes inside the site: routethru), a carry
 *  chain's from one slice to the next (COUT to CIN: the one way there is, cascade), a LUT RAM's
 *  (its cells are Vivado's to place, routedNetlist: lutram). A
 *  wire's or PIP's name nextpnr's report does not give as above: format, the net left out too.
 *  routed: nextpnr's --write JSON (text or object). -> { nets: [{ name, root, edges }], text, left: { reason: n } } */
export function routingLines(routed) {
  const json = typeof routed === 'string' ? JSON.parse(routed) : routed;
  const top = topOf(json), nets = [], left = {}, drivers = new Map(), rams = new Set();
  for (const [name, c] of Object.entries(top.cells || {})) {
    for (const [pin, bits] of Object.entries(c.connections || {})) {
      if (c.port_directions?.[pin] === 'output') for (const b of bits) drivers.set(b, name);
      if (c.attributes?.X_ORIG_TYPE === 'RAMD32') for (const b of bits) rams.add(b);
    }
  }
  const leave = (why) => { left[why] = (left[why] || 0) + 1; };
  for (const [name, n] of Object.entries(top.netnames || {})) {
    const t = String(n.attributes?.ROUTING || '').split(';');
    if (t.length < 3) continue;
    const roots = [], edges = [];
    let bad = null, constant = false;
    for (let i = 0; i + 1 < t.length; i += 3) {
      if (!t[i]) continue;
      const w = wireOf(t[i]);
      if (!w) { bad = 'format'; break; }
      if (t[i + 1] === '') continue;
      const p = pipOf(t[i + 1]);
      if (!p) { bad = 'format'; break; }
      if (/^(GND|VCC)_WIRE/.test(p.src) || /^(GND|VCC)_WIRE/.test(w.name)) constant = true;
      if (w.site) continue;
      const up = wireOf(`X${p.gx}Y${p.gy}/${p.src}`);
      if (up.site) {
        if (!up.site.prefix) { bad = 'format'; break; }
        roots.push({ gx: w.gx, gy: w.gy, wire: w.name, sgx: p.gx, sgy: p.gy, ...up.site });
      } else edges.push({ gx: w.gx, gy: w.gy, wire: w.name, pgx: p.gx, pgy: p.gy, src: p.src });
    }
    if (bad) { leave(bad); continue; }
    if (constant) { leave('const'); continue; }
    if (!roots.length) { if (edges.length) leave('noroot'); continue; }
    if (roots.length > 1) { leave('routethru'); continue; }
    if (!edges.length) continue;
    if (roots[0].pin === 'COUT') { leave('cascade'); continue; }
    if (n.bits?.some((b) => rams.has(b))) { leave('lutram'); continue; }
    const driver = drivers.get(n.bits?.[0]) ?? null;
    if (/[\t\n]/.test(`${name}${driver}`)) throw new Error(`a net's or a cell's name with a tab or a newline: ${JSON.stringify([name, driver])}`);
    nets.push({ name, root: roots[0], driver, edges });
  }
  nets.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const text = nets.map(({ name, root: r, driver, edges }) => [`NET\t${name}`, `R\t${r.gx}\t${r.gy}\t${r.wire}\t${r.sgx}\t${r.sgy}\t${r.prefix}\t${r.sx}\t${r.sy}\t${r.pin}`,
    ...(driver ? [`D\t${driver}`] : []), ...edges.map((e) => `E\t${e.gx}\t${e.gy}\t${e.wire}\t${e.pgx}\t${e.pgy}\t${e.src}`)].join('\n')).join('\n');
  return { nets, text: text && `${text}\n`, left };
}

/** The part of measure.tcl that fixes nextpnr's routing (#9216, routing.txt: routingLines'), after the placement's part
 *  (PLACEMENT_TCL's tiles, siteOf) and place_design: each wire's node (its tile from its grid point), each net's tree of
 *  nodes, the net Vivado has at its root's site pin; the tree written as Vivado's route (a branch in braces, the line
 *  going on with the last child) and set as the net's FIXED_ROUTE. A net is fixed only when it is the root's driver's and none of
 *  its cells is one the placement's part could not place (notPlaced): its route would end where they are not. One Vivado
 *  says has an antenna or a conflict as fixed is unfixed: one such net makes route_design refuse them all. routing.rpt: a
 *  line per net not fixed (UNMAPPED: a wire with no node, no net at the site pin, another cell's, a cell not placed;
 *  FAILED: set_property's error, or the net's ROUTE_STATUS), then the counts; asked.txt: each fixed
 *  net's nodes, as Vivado names it (routedNumbers compares them with the nodes Vivado routed it through). */
export const ROUTING_TCL = `# nextpnr's routing (#9216): routing.txt's nets fixed as nextpnr routed them
proc wireNode {tiles gx gy w} {
  if {![dict exists $tiles "$gx,$gy"]} { return "" }
  return [lindex [get_nodes -quiet -of_objects [get_wires -quiet "[dict get $tiles "$gx,$gy"]/$w"]] 0]
}
proc netAt {sp} {
  set n [get_nets -quiet -of_objects [get_site_pins -quiet $sp]]
  if {[llength $n] != 1} { set n [get_nets -quiet -of_objects [get_pins -quiet -of_objects [get_site_pins -quiet $sp]]] }
  if {[llength $n] != 1} { return "" }
  return [lindex $n 0]
}
proc routeOf {kids n} {
  set out $n
  while {[dict exists $kids $n]} {
    set ks [dict get $kids $n]
    foreach k [lrange $ks 0 end-1] { append out " { [routeOf $kids $k] }" }
    set n [lindex $ks end]
    append out " $n"
  }
  return $out
}
set rfixed 0; set rfailed 0; set runmapped 0
set rpt [open routing.rpt w]; set asked [open asked.txt w]
proc fixRoute {} {
  global rname root driver kids bad vnet nodes rpt asked rfixed rfailed runmapped notPlaced
  if {$rname eq ""} { return }
  if {$bad ne ""} { incr runmapped; puts $rpt "UNMAPPED\\t$rname\\t$bad"; return }
  if {$vnet eq ""} { incr runmapped; puts $rpt "UNMAPPED\\t$rname\\tno net at its site pin"; return }
  set of {}
  foreach c [get_cells -quiet -of_objects [get_pins -quiet -leaf -of_objects $vnet]] { lappend of [get_property NAME $c] }
  if {$driver ne "" && [lsearch -exact $of $driver] < 0} { incr runmapped; puts $rpt "UNMAPPED\\t$rname\\tanother net at its site pin: $vnet"; return }
  foreach c $of { if {[dict exists $notPlaced $c]} { incr runmapped; puts $rpt "UNMAPPED\\t$rname\\ta cell of it not where nextpnr put it: $c"; return } }
  set r "{ [routeOf $kids $root] }"
  if {[catch {set_property FIXED_ROUTE $r $vnet} err]} { incr rfailed; puts $rpt "FAILED\\t$rname\\t$vnet\\t[string map {"\\n" " "} $err]"; return }
  set st [get_property ROUTE_STATUS $vnet]
  if {$st eq "ANTENNAS" || $st eq "CONFLICTS"} { incr rfailed; puts $rpt "FAILED\\t$rname\\t$vnet\\t$st"; set_property IS_ROUTE_FIXED 0 $vnet; catch {route_design -unroute -nets $vnet}; return }
  incr rfixed
  puts $asked "NET\\t$vnet"
  foreach n $nodes { puts $asked "NODE\\t$n" }
}
set rname ""
set rin [open routing.txt r]
while {[gets $rin line] >= 0} {
  set f [split $line "\\t"]
  switch -- [lindex $f 0] {
    NET { fixRoute; set rname [lindex $f 1]; set root ""; set driver ""; set kids [dict create]; set bad ""; set vnet ""; set nodes {} }
    R {
      lassign $f - gx gy w sgx sgy prefix sx sy pin
      set root [wireNode $tiles $gx $gy $w]
      if {$root eq ""} { set bad "no node X\${gx}Y\${gy}/$w"; continue }
      lappend nodes $root
      set site [siteOf $tiles $sgx $sgy $prefix $sx $sy]
      if {$site ne ""} { set vnet [netAt $site/$pin] }
    }
    D { set driver [lindex $f 1] }
    E {
      if {$bad ne ""} { continue }
      lassign $f - gx gy w pgx pgy src
      set child [wireNode $tiles $gx $gy $w]
      set parent [wireNode $tiles $pgx $pgy $src]
      if {$child eq "" || $parent eq ""} { set bad "no node [expr {$child eq "" ? "X\${gx}Y\${gy}/$w" : "X\${pgx}Y\${pgy}/$src"}]"; continue }
      if {$child eq $parent || [lsearch -exact $nodes $child] >= 0} { continue }
      dict lappend kids $parent $child
      lappend nodes $child
    }
  }
}
fixRoute
close $rin; close $asked
puts $rpt "FIXED\\t$rfixed\\nFAILED\\t$rfailed\\nUNMAPPED\\t$runmapped"
`;

/** route_design on nextpnr's routing (#9216): the nets not fixed routed by Vivado, the fixed ones kept; when Vivado
 *  refuses the fixed routes as a whole (route_design's error), they are unfixed and the design routed again
 *  (FALLBACK in routing.rpt: Vivado's routing then, nextpnr's placement only); KEPT: the fixed nets still fixed and
 *  routed. routing.rpt closed. */
export const ROUTE_TCL = `if {[catch {route_design} err]} {
  puts $rpt "FALLBACK\\t[string map {"\\n" " "} $err]"
  set_property IS_ROUTE_FIXED 0 [get_nets -quiet -hierarchical -filter {IS_ROUTE_FIXED}]
  route_design
}
puts $rpt "KEPT\\t[llength [get_nets -quiet -hierarchical -filter {IS_ROUTE_FIXED && ROUTE_STATUS == ROUTED}]]"
close $rpt
`;

/** routing.rpt's counts: { fixed, failed, unmapped, kept, fallback } (fallback: route_design's error, or null), or null
 *  with none. */
export function routingCounts(text) {
  const n = (k) => { const m = new RegExp(`^${k}\\t(\\d+)$`, 'm').exec(text); return m ? +m[1] : null; };
  const c = { fixed: n('FIXED'), failed: n('FAILED'), unmapped: n('UNMAPPED'), kept: n('KEPT'), fallback: /^FALLBACK\t(.*?)\r?$/m.exec(text)?.[1] ?? null };
  return c.fixed === null ? null : c;
}

/** routing.rpt's first n nets not fixed, why, a line each (a tab as a space), 300 characters at most. */
export const routingProblems = (text, n = 5) => String(text).split(/\r?\n/).filter((l) => /^(UNMAPPED|FAILED)\t.*\t/.test(l)).slice(0, n).map((l) => l.replace(/\t/g, ' ').slice(0, 300));

/** placement.rpt's cells not placed, a line each reason and the BEL's kind, the first of each and how many: what Vivado says of
 *  them (at most n lines, 300 characters each). */
export function placementProblems(text, n = 8) {
  const kinds = new Map();
  for (const l of String(text).split(/\r?\n/)) {
    const [why, cell, at = '', err = ''] = l.split('\t');
    if (!/^(MISSING|NOSITE|FAILED)$/.test(why) || !cell || /^\d+$/.test(cell)) continue;
    const key = `${why} ${/\/[A-D]?(\w+)$/.exec(at)?.[1] ?? ''} ${/\[[^\]]+\]/.exec(err)?.[0] ?? ''}`, k = kinds.get(key) || { first: `${why} ${cell} ${at} ${err}`.trim(), count: 0 };
    kinds.set(key, { ...k, count: k.count + 1 });
  }
  return [...kinds.values()].slice(0, n).map((k) => `${k.count} x ${k.first}`.slice(0, 300));
}

/** Vivado's errors and critical warnings of a log, each said once, the first n, 300 characters each. */
export const vivadoErrors = (log, n = 12) => [...new Set(String(log).split(/\r?\n/).filter((l) => /^(ERROR|CRITICAL WARNING):/.test(l)).map((l) => l.slice(0, 300)))].slice(0, n);

/** Whether Vivado routed each fixed net through the nodes asked (asked.txt: ROUTING_TCL's) -> { same, differ }: a net
 *  the same when the nodes of its PIPs after route_design (routes: parseRoutes' of routes.txt) are the nodes asked. */
export function routesKept(askedText, routes) {
  const asked = new Map();
  let net = null;
  for (const line of String(askedText).split(/\r?\n/)) {
    const [k, v] = line.split('\t');
    if (k === 'NET') asked.set(net = v, new Set());
    else if (k === 'NODE' && net !== null && v) asked.get(net).add(v);
  }
  const routed = new Map(routes.nets.map((n) => [n.name, new Set(n.pips.flat())]));
  let same = 0, differ = 0;
  for (const [name, nodes] of asked) {
    const r = routed.get(name);
    if (r && r.size === nodes.size && [...nodes].every((x) => r.has(x))) same++; else differ++;
  }
  return { same, differ };
}

/** nextpnr's critical path of each clock (its --report's critical_paths) as SAME_PATHS_TCL reads them (samepaths.txt,
 *  "PATH\t<clock>\t<from cell>\t<to cell>" a line) and its numbers: { text, paths: [{ clock, from, to, nextpnrNs }] }
 *  (nextpnrNs: the path's delays, clock to output, logic, routing and setup). */
export function samePathLines(report) {
  const paths = [];
  for (const cp of report?.critical_paths || []) {
    const p = cp.path || [];
    const from = p[0]?.from?.cell, to = p.at(-1)?.to?.cell;
    if (!from || !to || /[\t\n]/.test(`${cp.from}${from}${to}`)) continue;
    paths.push({ clock: cp.from || '?', from, to, nextpnrNs: +p.reduce((s, e) => s + (e.delay || 0), 0).toFixed(3) });
  }
  return { text: paths.map((p) => `PATH\t${p.clock}\t${p.from}\t${p.to}\n`).join(''), paths };
}

/** The part of measure.tcl that times nextpnr's critical paths (samepaths.txt) in Vivado, after route_design: the worst
 *  path between the same two cells (the placement's cells dict), written in samepaths.rpt after a line "PATH\t<clock>"
 *  ("PATH\t<clock>\tMISSING" when a cell is not Vivado's). */
export const SAME_PATHS_TCL = `set sp [open samepaths.rpt w]
set spin [open samepaths.txt r]
while {[gets $spin line] >= 0} {
  lassign [split $line "\\t"] - clock from to
  if {![dict exists $cells $from] || ![dict exists $cells $to]} { puts $sp "PATH\\t$clock\\tMISSING"; continue }
  puts $sp "PATH\\t$clock"
  puts $sp [report_timing -from [dict get $cells $from] -to [dict get $cells $to] -delay_type max -max_paths 1 -input_pins -return_string]
}
close $spin; close $sp
`;

/** samepaths.rpt as Vivado's numbers of nextpnr's paths: [{ clock, missing, dataPathNs, periodNs, logicNs, routeNs,
 *  levels }] in samepaths.txt's order (periodNs: the requirement less the slack, the period that path needs, as
 *  nextpnr's delay, setup and skew included). parsePaths: parseTimingPaths. */
export function samePathNumbers(text, parsePaths) {
  return String(text).split(/^(?=PATH\t)/m).filter((c) => c.startsWith('PATH\t')).map((chunk) => {
    const [clock, missing] = chunk.split(/\r?\n/)[0].split('\t').slice(1);
    const p = missing === 'MISSING' ? null : parsePaths(chunk)[0];
    const periodNs = p && p.requirementNs !== null && p.slackNs !== null ? +(p.requirementNs - p.slackNs).toFixed(3) : null;
    return { clock, missing: !p, dataPathNs: p?.dataPathNs ?? null, periodNs, logicNs: p?.logicNs ?? null, routeNs: p?.routeNs ?? null, levels: p?.levels ?? null };
  });
}

/** nextpnr's numbers of the run whose routing Vivado times: { fmaxMHz (the slowest clock's, as the open flow reports
 *  it), logicNs, routeNs, from, to (its critical path's) }. split: nextpnrPathSplit's of the report. */
export function nextpnrRun(report, split) {
  const f = Object.values(report?.fmax || {}).map((x) => +x.achieved.toFixed(2));
  const crit = Object.entries(split).sort((a, b) => b[1].totalNs - a[1].totalNs)[0];
  const cp = (report?.critical_paths || []).find((c) => c.from === crit?.[0]);
  return { fmaxMHz: f.length ? Math.min(...f) : null, logicNs: crit?.[1].logicNs ?? null, routeNs: crit?.[1].routeNs ?? null,
    from: cp?.path?.[0]?.from?.cell ?? null, to: cp?.path?.at(-1)?.to?.cell ?? null };
}

const r2 = (x) => (x === null || x === undefined ? null : +x.toFixed(2));

/** The comparison's rows (#9216) of the measurement file's designs measured on nextpnr's routing: [{ board, name,
 *  nextpnr, vivado (MHz), ratio (nextpnr's / Vivado's), nets: { fixed, kept, same, left }, fallback, paths: the same
 *  paths' ratio, nextpnr's delay / Vivado's period, the worst }]. */
export function routedRows(measurement) {
  const rows = [];
  for (const [board, ex] of Object.entries(measurement?.examples || {})) {
    for (const [name, d] of Object.entries(ex)) {
      const r = d.nextpnrRouting;
      if (!r) continue;
      const np = r.nextpnr?.fmaxMHz ?? null, vv = r.vivado?.fmaxMHz ?? null;
      const pr = (r.samePaths || []).filter((p) => p.nextpnrNs && p.periodNs).map((p) => p.nextpnrNs / p.periodNs);
      rows.push({ board, name, nextpnr: np, vivado: vv, ratio: np && vv ? r2(np / vv) : null,
        nets: { fixed: r.routing?.fixed ?? null, kept: r.routing?.kept ?? null, same: r.routing?.same ?? null, left: r.routing?.left ?? null },
        fallback: r.routing?.fallback ?? null, paths: pr.length ? r2(Math.max(...pr)) : null });
    }
  }
  return rows;
}

/** The boards (BOARDS: { board: part }) in the scheduled run's order: first's, then one of each part not measured by them,
 *  then the others. */
export function boardOrder(boards, first) {
  const seen = new Set(first.map((b) => boards[b])), rest = Object.keys(boards).filter((b) => !first.includes(b));
  const parts = rest.filter((b) => !seen.has(boards[b]) && seen.add(boards[b]));
  return [...first, ...parts, ...rest.filter((b) => !parts.includes(b))];
}

/** What a scheduled measurement of a design says (m: --out's content) -> { result } (measured as asked: null; else what
 *  Vivado did with nextpnr's routes: refused, not kept, or no answer in its time: a result, said) or { broken } (the script's
 *  or Vivado's failure, which measured nothing); usable: its timing is of nextpnr's routes, most of them at least. */
export function routedVerdict(m, board, name) {
  const error = m.failed?.[board]?.[name], r = m.examples?.[board]?.[name]?.nextpnrRouting;
  // (124: timeout's own exit code, run.sh)
  if (error) return /exited with 124$/.test(error) ? { result: 'Vivado did not finish in its time' } : { broken: error };
  if (!r) return { broken: 'not measured' };
  if (r.sameNetlist !== true) return { broken: 'not nextpnr\'s netlist' };
  const n = r.routing;
  if (!n) return { broken: 'no count of its routes' };
  if (n.fallback) return { result: `Vivado refused nextpnr's routes: ${n.fallback}` };
  // (no route found in Vivado's device at all, or most of them: the script's names, not Vivado's answer)
  if (n.unmapped > n.fixed + n.failed || n.fixed + n.failed === 0) return { broken: `${n.unmapped} of ${n.fixed + n.failed + n.unmapped} routes not found in Vivado's device` };
  const usable = 2 * n.kept > n.fixed + n.failed + n.unmapped;
  if (n.failed) return { result: `Vivado refused ${n.failed} of ${n.fixed + n.failed} routes`, usable };
  return { result: n.kept === n.fixed ? null : `${n.kept} of ${n.fixed} fixed routes kept`, usable };
}

/** routedRows as a Markdown table (the issue's, #9216's phase b). */
export function routedTable(measurement) {
  const left = (o) => Object.values(o || {}).reduce((s, n) => s + n, 0);
  return ['| Board | Example | MHz: nextpnr | MHz: Vivado, same routing | nextpnr / Vivado | Same paths: nextpnr / Vivado | Nets fixed / kept / same (left to Vivado) |',
    '|---|---|---|---|---|---|---|',
    ...routedRows(measurement).map((r) => `| ${r.board} | ${r.name} | ${r.nextpnr ?? '–'} | ${r.vivado ?? '–'} | ${r.ratio ?? '–'} | ${r.paths ?? '–'} | ${r.fallback ? `FALLBACK (${r.fallback.slice(0, 60)})` : `${r.nets.fixed ?? '–'} / ${r.nets.kept ?? '–'} / ${r.nets.same ?? '–'} (${left(r.nets.left)})`} |`)].join('\n');
}
