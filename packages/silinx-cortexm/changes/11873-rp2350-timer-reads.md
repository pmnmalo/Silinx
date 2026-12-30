In detail:

- **The RP2350's TIMERAWH and TIMERAWL read with no peripheral told the cycles of the lag (#11873):** the timer gives the count
  those cycles bring it to, so that a busy wait on it (the Pico SDK's `busy_wait_until`, `time_us_64`) no longer tells every block,
  and asks its next event, twice a turn. A device of the bus may give such a value by `countRead(offset, size)`, asked before `read`.
