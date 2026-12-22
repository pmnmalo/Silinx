In short:

- **Silinx starts lighter:** the library that lays schematics out (1.6 MB) is loaded by the first drawing that needs it.

In detail:

- **ELK loaded at its first use (#9577, the audit's C8, #9330):** the local server's page no longer loads `elk.bundled.js` with
  every start. Convert to Schematic, a circuit's schematic, the RTL and Technology Schematics and Rearrange Schematic wait for
  it (`web/js/elk.js`), and draw what they drew before. The standalone Silinx.html has it inside, as before. The start-up
  budget's test counts the scripts of `index.html` too, so that a library put back there fails it.
