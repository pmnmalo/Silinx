In detail:

- **Class qualifiers (#8804):** src/sv-class.js keeps a static property in a cell (`{ op: 'sprop' }`, its value per run
  in the simulator's statics), checks local, protected and const members where they are bound, fills a `typedef class`'s
  description when the class is declared, and binds an extern method's body (`C::f`) in its class; `{ op: 'copy' }` is
  `new h`. A class node (`k: 'svc'`) is never constant (elaborate.js's constParts, elab-call.js's impure). The Verilog
  parser reads `typedef class C;`, `extern` prototypes, `function C::f(…)` and `C::f(…);`, `new h`.
