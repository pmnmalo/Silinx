In short:

- A selected cable's Properties, on a System project's bench, list its wires pin by pin: the pins at both ends, their
  levels and each wire's direction, a 5 V output into a 3.3 V input marked.

In detail:

- **A cable's wiring in its Properties (#6657, part of #6590):** the Circuit editor's Properties of a selected cable add
  its Wiring, as the System editor's Wiring view showed it (#5216) and from the same analysis (core/system-check.js
  analyzeSystem's wires, the cable's only): a row per wire, its signal, the pin at each end (an FPGA's package pin after
  it, what its board says the pin is its tip), the levels, its arrow towards the input, the cable's first end on the left;
  a wire whose levels the check warns of (a 5 V output on a 3.3 V input) marked ⚠, its warning its tip (the warning
  itself the System check's, in the console). web/js/circuit-cable-wiring.js; Portuguese. Test: the UI test
  circuit-cable-wiring (the uart-avr example's UART cable, its two wires, the Uno's 5 V D1 into the FPGA's 3.3 V rx
  marked, Portuguese, no warnings).
