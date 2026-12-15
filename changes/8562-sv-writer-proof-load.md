In detail:

- **sv-writer's equivalence proofs wait for their verdict (#8562):** `test/sv-writer.test.js` proves each example's
  drawing's SystemVerilog equivalent to its Verilog; the proof of the ESP32-C3's and ESP32-S3's benches (5 s alone)
  reached the product's 60 s time limit on CI's loaded unit part (three files at a time beside the toolchain's
  heaviest) and said `timeout`. The test now waits for the proof's verdict, up to the time a test file may take.
