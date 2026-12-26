In detail:

- **A Zynq's PL's interrupt at the same clock whatever the windows (#4692, #10589):** the compiled program's engine run in windows longer
  than the interrupt's way there and back (over 2 µs, longer than a bench's) could take it late, more so with its waits
  passed. It now runs in stretches no longer than that. A bench's runs are as before: its windows are 1 µs at most, now tested.
