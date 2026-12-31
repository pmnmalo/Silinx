In short:

- **VHDL**: an `&` of arrays as elements gives each one from left to right, whatever its direction.

In detail:

- **VHDL: an `&` of arrays as elements (#12028):** for an array of arrays, `n <= d & d;`, `d` declared `(1 downto 0)` and the elements of `n` `(0 to 1)`, gave each element turned, with no message. The elements are matched from left to right, as in an assignment and in the aggregate `(d, d)`.
