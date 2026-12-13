In detail:

- **Two UI tests mended (#8375, #8376):** the lock example's waits for the Design pane's rows to be drawn before comparing
  them; the drawings' language test leaves the bench's circuit out of its Verilog round trip, a drawing of the bench having
  no HDL file since #8219, and checks it has none.
