In short:

- **Verilog**: `localparam W = $bits(r);` of a signal or a port declared before it is read, where it was "'r' is not declared".

In detail:

- **Verilog: `$bits` of a signal in a parameter (#11252):** `$bits`, `$size`, `$left` and the like of a port, a net, a variable, a memory, a struct and its members, a part or an expression of them are constants in a `parameter`, a `localparam` and a `typedef` that follow their declaration. The value of a signal there is still an error.
