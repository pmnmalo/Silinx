In short:

- **View C Model:** a design that writes part of an array's element (a memory with byte enables) has its C model.

In detail:

- **The C model of a part written (#9721):** part of an array's element (`m[i][3:0] <= v`, `m(i)(3 downto 0) <= v`), which
  stopped it with an internal error, a part of a part, and a Verilog part-select of a variable position (`y[k +: 4] <= v`)
  are modelled as the simulator writes them: only the bits inside the element, none with an index out of the array.
  A VHDL slice whose bounds come from signals (`q(to_integer(k) + 3 downto to_integer(k)) <= v`) writes as many bits as
  its bounds say, and a record's fields have each their own width: both gave wrong values.
  Tests: `test/hdl-c.test.js`, the C compiled and compared with the simulator, in Verilog and VHDL.
