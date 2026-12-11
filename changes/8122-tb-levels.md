In short:

- **The examples' test benches pass on every board and bare chip:** lock-fpga made on a bare chip, the EDGE Spartan 6
  or the Mimas V2 no longer fails its simulation ("after reset: the digit enables are 1000"), nor vga-fpga on a board of
  another clock (the Basys 3, the iCEBreaker).

In detail:

- **An example's test bench sets its own clock and levels (#8122):** New Project writes the board's clock and levels as
  the defaults of the top's generics (CLK_HZ; BTN_LOW, SW_LOW, AN_LOW: active-low buttons and switches on the Numato
  boards, active-high digit enables on the EDGE Spartan 6 and on a bare chip's bench), and the examples' test benches
  took those defaults as the Basys2's: on a bare XC6SLX4, 10 of the 12 failed; vga-fpga's on any board of another clock.
  Each test bench now sets in its instance's generics or parameters the levels it drives and reads, and vga-fpga's its
  50 MHz clock; `test/examples-tb-levels.test.js` runs each with its top's defaults another board's (100 MHz, 12 MHz).
- **A simulation model synthesized with the test bench's boolean generics too (#8122):** a test bench's boolean
  generics (the levels it gives its top) were skipped, with a warning, and the model synthesized with the top's
  defaults, the board's; the open toolchain's post-synthesis, post-translate, post-map and post-route models now take
  them (`core/sim-model.js` dutGenerics, the elaboration's generics, a model's entity declaring them, a Verilog model's
  as 0 / 1).
