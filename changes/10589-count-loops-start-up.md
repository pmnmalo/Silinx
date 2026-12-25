In detail:

- The pass of a Zynq program's delays is loaded by the engine that uses it, not by the C interpreter as the page starts: the page's
  start-up is within its 636 modules again (part of #10589).
