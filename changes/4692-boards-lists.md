In detail:

- **The PYNQ-Z1 and the PYNQ-Z2 in the tests' lists of boards (#4692):** the three UI tests that read the boards offered by
  New Project and Design Properties expect them too, as do the tests of the boards' RGB LEDs and of Vivado's builds of the
  examples (their parts, without which each of the two boards' builds would have failed its last checks). The UI tests'
  check of untranslated text knows TUL's name, the same in Portuguese.
