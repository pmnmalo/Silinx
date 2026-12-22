#!/usr/bin/env python3
# Exact synthesis of small windows (#7336, scripts/exact-resynth.mjs): for each window, a function of a few inputs given
# by its truth table, the fewest K-LUTs computing it, found with CP-SAT (OR-Tools). The network has r steps; step i
# reads K signals among the inputs and the steps before it (slots, each an index), its LUT's bits are variables, and
# every minterm's value of every step is a variable tied to them by element constraints; the last step is the output.
#
#   python3 exact-resynth.py [budget seconds] < windows.json > results.json
#   windows: [{ "n": inputs, "tts": [[bits, minterm 0 first], …], "luts": r, "k": K, "seconds": s,
#              "care": [minterms that matter] (optional, the rest don't-cares), "fewest": true (optional, below r too) }]
#   results: [{ "ok": true, "steps": [{ "ins": [signal…], "tt": [bits] }], "outs": [step…] } | { "ok": false, "status": "…" }]
#   (a signal: 0…n-1 an input, n+i step i)
import json
import sys


def solve(n, tts, r, k, seconds, care=None):
    from ortools.sat.python import cp_model
    m = cp_model.CpModel()
    T = 1 << n
    ts = care if care is not None else range(T)                  # (the care set's minterms, #8180: the others free)
    k = min(k, n + r - 1)
    val = [[(t >> j) & 1 for t in range(T)] for j in range(n)]   # (the inputs' columns: constants)
    steps = []
    for i in range(r):
        cand = n + i
        slots = [m.NewIntVar(0, cand - 1, f's{i}_{j}') for j in range(k)]
        for j in range(k - 1):
            m.Add(slots[j] < slots[j + 1])                         # (distinct, ordered: no symmetric copies)
        f = [m.NewBoolVar(f'f{i}_{p}') for p in range(1 << k)]
        x = {}
        for t in ts:
            col = [val[c][t] if c < n else steps[c - n][2][t] for c in range(cand)]
            bits = []
            for j in range(k):
                v = m.NewBoolVar('')
                m.AddElement(slots[j], col, v)
                bits.append(v)
            a = m.NewIntVar(0, (1 << k) - 1, '')
            m.Add(a == sum(b * (1 << j) for j, b in enumerate(bits)))
            y = m.NewBoolVar('')
            m.AddElement(a, f, y)
            x[t] = y
        steps.append((slots, f, x))
    outs = []
    for o, tt in enumerate(tts):
        idx = m.NewIntVar(0, r - 1, f'o{o}')
        for t in ts:
            m.AddElement(idx, [st[2][t] for st in steps], m.NewConstant(tt[t]))
        outs.append(idx)
    for i in range(r):                                             # (every step an output or read by a later one)
        used = []
        for idx in outs:
            b = m.NewBoolVar('')
            m.Add(idx == i).OnlyEnforceIf(b)
            m.Add(idx != i).OnlyEnforceIf(b.Not())
            used.append(b)
        for i2 in range(i + 1, r):
            for s in steps[i2][0]:
                b = m.NewBoolVar('')
                m.Add(s == n + i).OnlyEnforceIf(b)
                m.Add(s != n + i).OnlyEnforceIf(b.Not())
                used.append(b)
        m.AddBoolOr(used)
    sv = cp_model.CpSolver()
    sv.parameters.max_time_in_seconds = seconds
    sv.parameters.num_workers = 1
    st = sv.Solve(m)
    if st not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {'ok': False, 'status': sv.StatusName(st)}
    return {'ok': True, 'steps': [{'ins': [sv.Value(s) for s in sl], 'tt': [sv.Value(b) for b in f]} for sl, f, _ in steps],
            'outs': [sv.Value(i) for i in outs]}


def main():
    import time
    budget = float(sys.argv[1]) if len(sys.argv) > 1 else float('inf')   # (the batch's seconds: the rest skipped)
    start, out = time.monotonic(), []
    for w in json.load(sys.stdin):
        if time.monotonic() - start > budget:
            out.append({'ok': False, 'status': 'SKIPPED'})
            continue
        r = solve(w['n'], w['tts'], w['luts'], w['k'], w.get('seconds', 2), w.get('care'))
        # (the fewest LUTs, #8180: one fewer again while the solver finds a network and time is left)
        while w.get('fewest') and r['ok'] and len(r['steps']) > 1 and time.monotonic() - start <= budget:
            nxt = solve(w['n'], w['tts'], len(r['steps']) - 1, w['k'], w.get('seconds', 2), w.get('care'))
            if not nxt['ok']:
                break
            r = nxt
        out.append(r)
    json.dump(out, sys.stdout)


if __name__ == '__main__':
    main()
