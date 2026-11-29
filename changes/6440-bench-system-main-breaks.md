In detail:

- **main's checks after the System examples on a bench (#6440):** a part's node (its kinds' table `PART_KINDS`, its
  kind and its settings, `partNodeKind`, `partNodeProps`) moves as it is from core/bench-system.js to core/system-doc.js,
  already in the page's start, so the circuit's normal form no longer brings the bench's module into it (697 modules,
  the budget); bench-system.js re-exports it. The System made from a bench marks a System project's bench
  (`bench/bench.circ.json`) as newSystemFiles does (`bench: true`, not a node of the run; a Board project's shield is
  still one), and test/bench-system.test.js compares the examples' links with the run's (the System's and its bench's
  cables), as #6432's examples keep them.
