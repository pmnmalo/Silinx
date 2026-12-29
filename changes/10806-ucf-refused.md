In short:

- **I/O Pin Planning no longer writes over a UCF it cannot read:** a missing `;` is refused with its line, and the file stays as it was.

In detail:

- **`pin_planning` refuses a UCF with a syntax error (#10806)**, as it refuses the other formats', with its line: it took a missing `;`
  as one long pin name and saved it. A pin name not of the package's form is refused in a UCF and an XDC too.
- **Check Constraints takes a UCF's `OFFSET`, `VOLTAGE`, `TEMPERATURE`, `ENABLE` and `DISABLE` statements (#10806)**, which it called
  syntax errors, and says a missing `;` where it is missing.
