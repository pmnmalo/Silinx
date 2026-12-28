In short:

- **HDL mistakes:** a function called without one of its arguments (`to_unsigned(3)`) is now said at its line, with the
  argument that is missing.

In detail:

- **A mistake is said for what it is, not as an internal error (#11414):** a built-in function called without an argument it needs
  (`to_unsigned(3)`, `resize(a)`, `$clog2()`, `$countbits(a)`) is "missing argument 2 in call to 'to_unsigned'" at the call;
  `(others => '2')` as a constant is "'2' is not a std_logic value"; a Verilog number wider than 16 777 216 bits, and a port
  declared in a SystemVerilog package, are errors at their place, the rest of the file read. The range of a slice,
  `for i in s(3 downto 0)'range`, works, an attribute without its argument
  (`integer'image`) and a value alone as a Verilog statement (`r[0];`) are said too, a mistake in a function's body is told when it is called with a constant and with a
  signal, a `return;` in a function and a `return 1;` in a procedure are errors, and `2**(2**30)` is worked out at its result's width.
