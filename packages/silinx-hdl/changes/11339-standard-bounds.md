In detail:

- **The bounds of a VHDL expression's value (#11339):** `elab-bounds.js` notes them as each expression is bound, for a parameter, a port, a generic, a constant and a result with no range. A logic operator's are its left operand's own, of a run-time length too. A slice against its vector's direction carries `against`, an error where it is evaluated, written or synthesized; an `if` of a constant condition drops the branch that has one and is never taken.
