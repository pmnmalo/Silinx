In detail:

- **VHDL functions nested to the limit no longer overflow the stack (#11284):** a constant computed by functions that
  call one another 32 deep, the limit, each call inside an if, a loop and a case, needed 922 KB of Node's 984 KB stack
  and stopped now and then with "Maximum call stack size exceeded". The statements' binding is in functions of its own,
  with the same result: it needs 756 KB, less than in 16.0.3 (825 KB), and a test keeps it under 870.
