In detail:

- **main's repository checks pass again (#6440):** a bench part's node (its kind and settings: `partNodeKind`,
  `partNodeProps`, `NODE_PROPS`, `INSTRUMENT_PARTS`) moves to core/system-doc.js, already in the page's start-up, so the
  circuit's normal form no longer loads core/bench-system.js there (test/boot-size: 697 modules); the System made from a
  bench marks a System's bench (`bench/bench.circ.json`) `bench: true`, as the System examples' benches are since #6328,
  and test/bench-system compares its links with the System's and its bench's cables.
