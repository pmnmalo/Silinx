In short:

- **A guided lab checks a circuit:** a step of a lab can check a digital circuit, as *Check Circuit* does.

In detail:

- **A lab's step that checks a circuit (#3901):** the check `drawing` takes a `.circ.json`: it passes when the circuit has no
  error and exactly the warnings the step expects, its project's KiCad parts and modules read as its editor's Check reads
  them. The interface's Check Step and the MCP's `lab` give the same reasons.
