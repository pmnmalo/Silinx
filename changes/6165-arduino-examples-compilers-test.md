In detail:

- **The Arduino examples' compile tests by both compilers (#6165):** `test/processor-examples-arduino.test.js`'s "real
  arduino-cli" test named no arduino-cli in config.json, so since #5934 Compile Firmware built the sketches with
  Silinx's avr-gcc, downloaded again by every run into the test's own folder, and its first line was the download's
  note, not the compile's. It now names PATH's arduino-cli, its lines asserted exactly; a new test builds each example
  with Silinx's avr-gcc, kept in the tests' shared folder, its two download notes asserted on a first run only (progress
  notes, no warning); and one with the stand-in for arduino-cli, no avr-gcc kept and no network, checks that its lines
  are arduino-cli's alone and nothing is downloaded.
