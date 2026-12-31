In short:

- **A VHDL function or procedure declared first and given its body later, in an architecture or in a process, is no longer empty.**

In detail:

- **A function or a procedure declared, and given its body later in the same declarative part, is one (#12068)**, in the simulation and in
  the circuit: an architecture's, an entity's, a process's, a subprogram's own, a block's and a generate's, as a package's was. It was
  taken with no body, so its result was 0 in the circuit with no message. Overloads each take their own body, two may call each other,
  and a default may be in the declaration alone, a package's too.
- **One declared there and never given its body is an error at its line (#12068)**, in Check Syntax too. Test: vhdl-declared-first.
