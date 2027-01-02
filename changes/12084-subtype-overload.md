In short:

- **VHDL: an overloaded function called with a value of a subtype is the right one**, where the circuit could have been wrong with no message.

In detail:

- **VHDL: an overloaded function called with a value of a subtype (#12084)** of an enumeration, of an array or of a record is the one for its type: it was the one declared
  last, with no message, and the circuit with it.
