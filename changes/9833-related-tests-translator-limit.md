In detail:

- The test of the tests a pull request chooses lets a change of the translator to Verilog (`core/translate-to-verilog.js`)
  choose up to 39 test files, no longer 29: main was at 29 since #9732, so the translator's next test file failed it. A climb
  through the circuits' modules (75) still fails (#9833).
