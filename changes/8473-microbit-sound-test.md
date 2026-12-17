In detail:

- **micro:bit's sound test waits for its program (#8473):** the UI test presses A once the program shows its heart,
  not once the speaker says "no tone", which it says from the panel's first paint while MicroPython still loads; the load
  no longer counts against the 60 s the sound has to show.
