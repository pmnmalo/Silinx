In detail:

- **system-emu-fpga's UI test, BTN0's message waited for by the run's time (#8628):** the press waits for the design's
  message for 1 s of the run's own time (its debouncer and its message many times over), not 60 s of real time, which a
  slow runner's paced run had not reached; a message not sent then fails as such.
