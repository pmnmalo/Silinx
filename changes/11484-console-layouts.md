In short:

- **A console with thousands of lines no longer slows what writes to it.**

In detail:

- **The console is laid out once a frame, whatever lines came (#11484)**: every line laid the whole console out again, 1.1 ms each on a full one
  (5000 lines), 0.02 ms now. It follows its end as before, and stays where it is when the user has scrolled up.
