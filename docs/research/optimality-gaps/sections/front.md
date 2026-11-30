---
title: "Optimality gaps in automatic synthesis and optimisation for FPGAs: a state-of-the-art review"
author: "Pedro Maló"
date: "2026-11-28 (draft 1)"
---

# Abstract

Every stage of the FPGA design flow, from high-level synthesis (HLS) to routing, solves an NP-hard problem with
heuristics that report a result but not its distance from the optimum. This review asks, for each stage, what is
actually known about that distance: which exact methods exist and at what scale, which lower bounds or benchmarks
with known optima have been published, how large the measured gaps are, and which questions remain open. It covers
seven fronts: HLS scheduling, pipelining and binding; logic synthesis and technology mapping; packing and placement;
routing; predictability of quality of results (QoR); machine learning applied to EDA optimisation; and the
equivalence and correctness of aggressive optimisations. FPGAs are the core; ASIC work is included where it is the
reference for a technique. The review finds that optimality gaps are well characterised only where a benchmark with
a known optimum or a known upper bound was built (LEKO for mapping, PEKO and T-PEKO for placement, ILP-solved loops
for modulo scheduling; LEKU's upper bounds give lower bounds on the gap), and that these benchmarks are synthetic
instances (ASIC standard cells for PEKO, plain 4-LUTs for LEKO/LEKU, a simplified delay model for T-PEKO), date from
2003–2019 and were measured with tools of their time; where they were revisited, the gap moved quickly (PEKO's 2× in
2003 was roughly 20 % by 2005–06). No published work found certifies a congestion-aware routed-delay lower bound, or
any routed-delay bound on current benchmarks or devices, an end-to-end gap from C to the final clock period, or a
calibrated confidence interval for early QoR predictions on a real device. These gaps motivate the research line of
the Silinx open toolchain (issue #6091).

# Introduction

Automatic synthesis turns a description (C/C++, HDL, a drawing) into a configuration of a device. Each stage makes
choices among exponentially many alternatives: when each operation runs and on which unit (HLS), which network of
gates and LUTs computes each function (logic synthesis), where each cell goes (placement), and which wires carry each
signal (routing). The underlying problems are NP-hard (§§2–5), and the stages depend on one another circularly: the
clock period depends on routing, routing on placement, placement on timing estimates, and HLS schedules against delay
models that are only confirmed after routing. Industrial and academic tools resolve these problems with heuristics,
iterate between stages, and stop when a budget is spent or the constraints are met.

The consequence is that a tool's result says nothing about what was possible. A design that closes at 137 MHz may
have admitted 160 MHz; a mapping of 180 slices may have admitted 140. Three kinds of evidence can bound this
uncertainty:

1. **exact methods** (ILP, SAT/SMT, constraint programming, enumeration), which give the optimum on instances small
   enough to solve;
2. **benchmarks with a known optimum**, built so that the optimum is known by construction, against which heuristics
   at realistic scale can be measured;
3. **lower bounds** (relaxations, combinatorial bounds), which give a certified "no better than" for any instance.

The review organises the literature of each stage around these three kinds of evidence, and adds three fronts that
cut across the stages: predictability (how early and how well QoR can be known), machine learning (whether learned
optimisers close more of the gap than tuned heuristics) and equivalence (what it costs to prove that an aggressive
optimisation preserved the design's behaviour).

**Scope.** FPGAs are the core: Xilinx/AMD and Intel/Altera architectures, Lattice iCE40/ECP5, Gowin, the academic
architectures of VPR/VTR, and the open flows (Yosys, ABC, nextpnr, VTR, RapidWright). ASIC work is included where it
is the reference for a technique (analytical placement, macro placement by reinforcement learning, sequential
equivalence checking).

**Contributions.** (i) A per-stage account of the known optimality gaps, with every number traced to the page or
table of a source that was read; (ii) comparison tables per front (method, instance sizes, baseline, reported gap,
artifacts); (iii) a cross-cutting synthesis of the open problems (§9); (iv) the position of an open educational
toolchain, Silinx, with respect to them (§10).

## Method

The review was conducted per front, by systematic search and snowballing, between 2026-11-28 and its date of
publication. Each front's queries, sources, inclusion and exclusion criteria and counts are in Appendix A.

- **Sources.** DAC, ICCAD, DATE, ASP-DAC, ISPD, IWLS, MLCAD, FPGA (ISFPGA), FPL, FCCM, FMCAD, CAV, TCAD, TRETS, TVLSI,
  TODAES, Nature/PNAS (for the macro-placement debate), arXiv, and the source code and documentation of the open
  tools.
- **Inclusion.** Work that proposes an exact method, a lower bound, a benchmark with a known optimum, a measurement
  of a heuristic against the optimum or against another reference (commercial tool, hand design, post-route result),
  or a widely used heuristic that is the baseline of such measurements.
- **Evidence rule.** A number is reported only when it was read in a fetched full text, with its page, table or
  section. A statement taken only from an abstract is marked *[abstract]*; one that could not be checked at all is
  marked *[unverified]*, with the reason in Appendix A. Every bibliography entry's metadata (title, authors, venue,
  year, DOI) was checked against Crossref, dblp, arXiv or the paper's first page; the exceptions are noted in the
  entry.
- **Limits.** Papers behind publisher paywalls with no author copy or preprint could not be read; their claims are
  marked. Some authors' institutional hosts refused automated access. The marks are listed in Appendix A so that a
  reader with access can close them.

| Front | Section | Words | References | Full texts read |
|---|---|---|---|---|
| High-level synthesis | §2 | 4,276 | 43 | 25 |
| Logic synthesis and mapping | §3 | 3,533 | 49 | 28 |
| Packing and placement | §4 | 3,955 | 56 | 24 + nextpnr source |
| Routing | §5 | 3,557 | 42 | 13 + nextpnr source |
| Predictability | §6 | 3,715 | 59 | 24 |
| Machine learning for EDA | §7 | 3,431 | 51 | 36 |
| Equivalence and correctness | §8 | 2,909 | 64 | 18 |

The merged bibliography has 331 distinct works cited (some fronts cite the same work). The marks *[abstract]* and
*[unverified]* that remain are listed per front in Appendix A.
