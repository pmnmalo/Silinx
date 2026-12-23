In detail:

- **The translators, View C Model and Silinx HLS compared on random designs, in the nightly (#9760):** a random module and
  its translation, both simulated; a random module simulated and its C model compiled with the undefined-behaviour
  sanitizer; a random C function compiled, in the C simulation and as hardware. New seeds every run; a failing design is
  reduced and printed, a refusal counted apart, a fault of an open issue listed with its number. `npm run test:writers`
  runs one by hand, from any seed.
