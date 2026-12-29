In detail:

- **A UCF's syntax errors have a function of their own (#10806)**: `ucfSyntaxError` gives a text's first one with its line, those
  `checkUcf` reports; `xilinxPinError` says whether a pin's name has the form of a Xilinx package's;
  `statementsAt` gives a UCF's statements with their places in the text. `checkUcf` now says a `;` missing
  between two statements where it is missing, and takes `OFFSET`, `VOLTAGE`, `TEMPERATURE`, `ENABLE` and `DISABLE` as the UCF
  statements they are.
