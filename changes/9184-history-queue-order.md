In short:

- **A cable's ends in the order clicked:** a command chosen while the one before was still finishing could run ahead of
  one already waiting (a cable's first end picked after its second, its ends reversed).

In detail:

- **The project history's queued commands in the order chosen (#9184):** `web/js/history.js` `run(…, { queue: true })`
  lines a command up behind those already waiting, even while the step before is being made (`cur` cleared, its files
  read, its documents shown what it wrote), instead of running it at once ahead of them; with none waiting it still runs
  at once (#5263).
