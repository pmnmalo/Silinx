"""Windowed exact re-placement of nextpnr-ice40's placement on the iCE40 HX1K (#6623, the research line #6091).
Every window of W x W logic tiles is re-placed exactly by CP-SAT (OR-Tools): its LCs free inside the window, the
others and the carry chains fixed, minimising the critical path under a delay model calibrated on nextpnr-ice40's
routed paths, then the HPWL; improvements are kept, and sweeps repeat until no window improves. Driven by
scripts/exact-place.mjs, which places, routes and times the result with nextpnr.

  python3 exact-place.py placed.json out.json [W] [seconds per window] [sweeps]
  python3 exact-place.py --crit placed.json      the model's critical path (ps) and HPWL, no solver needed

Copyright 2026 Pedro Maló. AGPL-3.0-only."""
import json, sys, re, collections, time
if sys.argv[1] == '--crit':
    j = json.load(open(sys.argv[2])); OUT = None
else:
    j = json.load(open(sys.argv[1])); OUT = sys.argv[2]
    W = int(sys.argv[3]) if len(sys.argv) > 3 else 3; TW = float(sys.argv[4]) if len(sys.argv) > 4 else 10; SW = int(sys.argv[5]) if len(sys.argv) > 5 else 3
m = next(iter(j['modules'].values())); cells = m['cells']
pos = lambda b: (lambda g: (int(g[0]), int(g[1]), int(g[2] or 0)))(re.match(r'X(\d+)/Y(\d+)/[a-z]*(\d*)$', b).groups())
TILES = [(x, y) for x in range(1, 13) if x not in (3, 10) for y in range(1, 17)]
lcs = [n for n, c in cells.items() if c['type'] == 'ICESTORM_LC']
fixed = {n: pos(c['attributes']['NEXTPNR_BEL'])[:2] for n, c in cells.items() if c['type'] != 'ICESTORM_LC'}
slot0 = {n: pos(cells[n]['attributes']['NEXTPNR_BEL']) for n in lcs}
glob = {b for n, c in cells.items() if c['type'] == 'SB_GB' for p, d in c['port_directions'].items() if d == 'output' for b in c['connections'][p]}
netset = collections.defaultdict(set)
for n, c in cells.items():
    for p, bits in c['connections'].items():
        for b in bits:
            if isinstance(b, int) and b not in glob: netset[b].add(n)
nets = [sorted(s) for s in netset.values() if len(s) > 1]
chained = {n for n in lcs if any(isinstance(b, int) for b in (cells[n]['connections'].get('CIN') or []) + (cells[n]['connections'].get('COUT') or []))
           and int(str(cells[n]['parameters'].get('CARRY_ENABLE', '0')), 2)}
# an LC fed by a carry-out (COUT -> I3) sits right after its chain: it stays put with the chain
couts = {b for n in lcs for b in (cells[n]['connections'].get('COUT') or []) if isinstance(b, int)}
chained |= {n for n in lcs if any(b in couts for p in ('I0', 'I1', 'I2', 'I3') for b in (cells[n]['connections'].get(p) or []))}
def ckey(n):
    p = cells[n]['parameters']; cc = cells[n]['connections']
    if int(str(p.get('DFF_ENABLE', '0')), 2) == 0: return None
    return (tuple(cc.get('CLK', [])), tuple(cc.get('CEN', [])), tuple(cc.get('SR', [])), str(p.get('NEG_CLK')))
key = {n: ckey(n) for n in lcs}
drv = {}
for n in lcs:
    for b in cells[n]['connections'].get('O') or []:
        if isinstance(b, int): drv[b] = n
parcs = [(drv[b], c, pin) for c in lcs for pin in ('I0', 'I1', 'I2', 'I3') for b in (cells[c]['connections'].get(pin) or []) if isinstance(b, int) and b in drv and drv[b] != c]   # (a LUT fed back on itself: no path)
arcs = [(p, c) for p, c, _ in parcs]
# arcs into a flip-flop's clock enable or reset: endpoints of their own (routed through the tile's control tracks)
ctrlarcs = [(drv[b], c) for c in lcs for pin in ('CEN', 'SR') for b in (cells[c]['connections'].get(pin) or []) if isinstance(b, int) and b in drv]
LOGIC = {'I0': 460, 'I1': 400, 'I2': 390, 'I3': 330}   # a LUT input to its output (or to its flip-flop's setup)
# carry arcs: COUT -> CIN, 260 ps from the driver's input arrival (the chains stay where nextpnr put them)
cdrv = {}
for n in lcs:
    for b in cells[n]['connections'].get('COUT') or []:
        if isinstance(b, int): cdrv[b] = n
carcs = [(cdrv[b], c) for c in lcs for b in (cells[c]['connections'].get('CIN') or []) if isinstance(b, int) and b in cdrv]
# a carry-out into a LUT input (the chain's feed-out LC)
coarcs = [(cdrv[b], c) for c in lcs for pin in ('I0', 'I1', 'I2', 'I3') for b in (cells[c]['connections'].get(pin) or []) if isinstance(b, int) and b in cdrv]
cin = collections.defaultdict(list)
for p, c in carcs: cin[c].append(p)
def wire(dx, dy):
    """The routed delay (ps) of an arc dx, dy tiles long, from nextpnr-ice40's critical paths: neighbours 588; a
    straight run on span-4 then span-12 wires; a turn costs one more segment."""
    if dx <= 1 and dy <= 1: return 588
    if dx == 0 or dy == 0:
        d = dx + dy
        return 959 if d <= 2 else 1230 if d <= 7 else 1668 if d <= 12 else 1967
    d = dx + dy
    return 1274 if d <= 4 else 1650 if d <= 7 else 1900
WT = [wire(dx, dy) for dx in range(21) for dy in range(21)]
inarc = collections.defaultdict(list)
for p, c in arcs: inarc[c].append(p)
def crit(P):
    """The critical path of a placement under the delay model (ps): register-to-register, LUT and carry arrivals apart
    (a carry-out depends on I1, I2 and the carry-in, never on the LUT)."""
    A = {n: 0 for n in lcs}; C = {n: 0 for n in lcs}
    out = lambda p: 540 if key[p] is not None else A[p]
    for _ in range(len(lcs) + 2):
        ch = False
        for p, c, pin in parcs:
            v = out(p) + wire(abs(P[p][0] - P[c][0]), abs(P[p][1] - P[c][1]))
            if v + LOGIC[pin] > A[c]: A[c] = v + LOGIC[pin]; ch = True
            if pin in ('I1', 'I2') and v + 260 > C[c]: C[c] = v + 260; ch = True
        for p, c in carcs:
            if C[p] + 130 > C[c]: C[c] = C[p] + 130; ch = True
            if C[p] + LOGIC['I3'] > A[c]: A[c] = C[p] + LOGIC['I3']; ch = True
        for p, c in coarcs:
            if C[p] + 260 + LOGIC['I3'] > A[c]: A[c] = C[p] + 260 + LOGIC['I3']; ch = True
        if not ch: break
    ends = [A[n] for n in lcs if key[n] is not None] + [out(p) + wire(abs(P[p][0] - P[c][0]), abs(P[p][1] - P[c][1])) + 1130 for p, c in ctrlarcs]
    return max(ends)
def hpwl(P): return sum(max(P[c][0] for c in s) - min(P[c][0] for c in s) + max(P[c][1] for c in s) - min(P[c][1] for c in s) for s in nets)
def window(P, win, T):
    from ortools.sat.python import cp_model
    free = [n for n in lcs if P[n] in win and n not in chained]
    if len(free) < 2: return None
    M = cp_model.CpModel(); x = {}; X, Y = {}, {}
    for n in free:
        for t in win: x[n, t] = M.NewBoolVar('')
        M.AddExactlyOne(x[n, t] for t in win)
        X[n] = sum(t[0] * x[n, t] for t in win); Y[n] = sum(t[1] * x[n, t] for t in win)
    for n in lcs:
        if n not in X: X[n], Y[n] = P[n]
    for n, (a, b) in fixed.items(): X[n], Y[n] = a, b
    fixedcount = collections.Counter(P[n] for n in lcs if n not in free and P[n] in win)
    for t in win:
        M.Add(sum(x[n, t] for n in free) + fixedcount[t] <= 8)
        ks = collections.defaultdict(list)
        for n in free:
            if key[n] is not None: ks[key[n]].append(n)
        fk = {key[n] for n in lcs if n not in free and P[n] == t and key[n] is not None}
        lits = []
        for k, ns in ks.items():
            if k in fk: continue
            b = M.NewBoolVar(''); lits.append(b)
            for n in ns: M.AddImplication(x[n, t], b)
        if fk:
            for b in lits: M.Add(b == 0)
        else: M.Add(sum(lits) <= 1)
    # a tile's local tracks: at most 32 distinct input nets (I0-I3, CLK, CEN, SR of its LCs), as nextpnr-ice40 checks
    INP = ('I0', 'I1', 'I2', 'I3', 'CEN', 'SR')
    innets = {n: {b for p in INP for b in (cells[n]['connections'].get(p) or []) if isinstance(b, int) and b not in glob} for n in lcs}
    for t in win:
        fixednets = set().union(*[innets[n] for n in lcs if n not in free and P[n] == t]) if any(n not in free and P[n] == t for n in lcs) else set()
        u = {}
        for n in free:
            for b in innets[n] - fixednets:
                if b not in u: u[b] = M.NewBoolVar('')
                M.AddImplication(x[n, t], u[b])
        now = len(set().union(set(), *[innets[n] for n in lcs if P[n] == t]))
        M.Add(sum(u.values()) + len(fixednets) <= max(32, now))   # (a tile nextpnr filled past the count keeps its own)
    # timing: arrival for every LC whose fan-in cone touches a free one, others constants
    Ain = {n: M.NewIntVar(0, 100000, '') for n in lcs}; Cr = {n: M.NewIntVar(0, 100000, '') for n in lcs}
    Tc = M.NewIntVar(0, 100000, '')
    for p, c, pin in parcs:
        o = 540 if key[p] is not None else Ain[p]
        if c in free or p in free:
            dx, dy = M.NewIntVar(0, 20, ''), M.NewIntVar(0, 20, '')
            M.AddAbsEquality(dx, X[p] - X[c]); M.AddAbsEquality(dy, Y[p] - Y[c])
            w = M.NewIntVar(0, 3000, ''); M.AddElement(dx * 21 + dy, WT, w)
        else: w = wire(abs(P[p][0] - P[c][0]), abs(P[p][1] - P[c][1]))
        M.Add(Ain[c] >= o + w + LOGIC[pin])
        if pin in ('I1', 'I2'): M.Add(Cr[c] >= o + w + 260)
    for p, c in carcs: M.Add(Cr[c] >= Cr[p] + 130); M.Add(Ain[c] >= Cr[p] + LOGIC['I3'])
    for p, c in coarcs: M.Add(Ain[c] >= Cr[p] + 260 + LOGIC['I3'])
    for c in lcs:
        if key[c] is not None: M.Add(Ain[c] <= Tc)
    for p, c in ctrlarcs:
        o = 540 if key[p] is not None else Ain[p]
        if c in free or p in free:
            dx, dy = M.NewIntVar(0, 20, ''), M.NewIntVar(0, 20, '')
            M.AddAbsEquality(dx, X[p] - X[c]); M.AddAbsEquality(dy, Y[p] - Y[c])
            w = M.NewIntVar(0, 3000, ''); M.AddElement(dx * 21 + dy, WT, w)
        else: w = wire(abs(P[p][0] - P[c][0]), abs(P[p][1] - P[c][1]))
        M.Add(o + w + 1130 <= Tc)
    obj = []
    touched = [s for s in nets if any(c in free for c in s)]
    for s in touched:
        for C in (X, Y):
            lo, hi = M.NewIntVar(0, 17, ''), M.NewIntVar(0, 17, '')
            M.AddMinEquality(lo, [C[c] for c in s]); M.AddMaxEquality(hi, [C[c] for c in s]); obj.append(hi - lo)
    M.Minimize(1000 * Tc + sum(obj))
    for n in free:
        for t in win: M.AddHint(x[n, t], int(P[n] == t))
    sv = cp_model.CpSolver(); sv.parameters.max_time_in_seconds = T; sv.parameters.num_workers = 8
    st = sv.Solve(M)
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE): return None
    Q = dict(P)
    for n in free: Q[n] = next(t for t in win if sv.Value(x[n, t]))
    return Q, st == cp_model.OPTIMAL
P = {**fixed, **{n: slot0[n][:2] for n in lcs}}
c0, h0 = crit(P), hpwl(P); t0 = time.time()
if OUT is None:
    print(json.dumps({'lcs': len(lcs), 'crit_ps': c0, 'hpwl': h0})); sys.exit(0)
used = {P[n] for n in lcs}
xs = sorted({t[0] for t in used}); ys = sorted({t[1] for t in used})
for sweep in range(SW):
    better = 0; optimal = 0; nwin = 0
    for x0 in range(min(xs) - 1, max(xs) + 1):
        for y0 in range(min(ys) - 1, max(ys) + 1):
            win = [t for t in TILES if x0 <= t[0] < x0 + W and y0 <= t[1] < y0 + W]
            if not any(t in used for t in win): continue
            r = window(P, win, TW)
            if not r: continue
            nwin += 1; Q, opt = r; optimal += opt
            if (crit(Q), hpwl(Q)) < (crit(P), hpwl(P)): P = Q; better += 1; used = {P[n] for n in lcs}
    print(json.dumps({'sweep': sweep + 1, 'windows': nwin, 'optimal': optimal, 'improved': better, 'crit_ps': crit(P), 'hpwl': hpwl(P)}), flush=True)
    if not better: break
print(json.dumps({'lcs': len(lcs), 'nextpnr': {'crit_ps': c0, 'hpwl': h0}, 'windowed': {'crit_ps': crit(P), 'hpwl': hpwl(P)}, 'seconds': round(time.time() - t0)}))
# slots: chains keep theirs, the others fill their tile's free slots
usedslots = {slot0[n] for n in chained}; bel = {n: slot0[n] for n in chained}
for n in lcs:
    if n in bel: continue
    t = P[n]; s = next((t[0], t[1], z) for z in range(8) if (t[0], t[1], z) not in usedslots); usedslots.add(s); bel[n] = s
for n, (a, b, z) in bel.items(): cells[n]['attributes']['NEXTPNR_BEL'] = f'X{a}/Y{b}/lc{z}'
for nn in m['netnames'].values(): nn.get('attributes', {}).pop('ROUTING', None)
json.dump(j, open(OUT, 'w'))
