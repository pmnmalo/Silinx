In detail:

- **The synthesis's comparison with the RTL starts a register where its flip-flop does (#12037):** a register with no
  initial value that became a set flip-flop powers up at 1 on the Spartan-3E (#11726), while `test/diff-synth.js` ran the
  RTL with it at 0 or at X only, and said a difference that was none (`vtr-stereovision3`, in the Nightly). When those runs
  differ, the RTL is run once more from the netlist's own starts; a register with an initial value keeps it, so a wrong
  start or wrong logic is still a difference.
