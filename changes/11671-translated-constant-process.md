In short:

- **VHDL to Verilog**: a process that reads no signal gives its output its value, where the translated one stayed unknown.

In detail:

- **VHDL to Verilog: a process that reads no signal runs once, at the start (#11671):** `process (s) begin y <= "0110"; end process;` was an `always @*`, which waits for a change of what it reads and so never ran: y stayed unknown, with no message, and XST for the Spartan-3E refused the file. Constants given to signals or to parts of them are an `assign` each, and a process that does more (a loop, a variable, a bit given twice) an `initial` block that fills a reg of its own, the output assigned from it: XST for the Spartan-3E loses what an `initial` gives to an output, or to a part of a reg. A constant given with a delay (`y <= '1' after 5 ns;`) is an `initial` too. One that reads no signal and keeps the value of a variable from one event to the next is refused. Test: translate-reads.
- **VHDL to Verilog: a bit of a vector is read as the whole is (#11677):** `y <= s(1) after 5 ns;` was `always @(y)`, which never follows s, and a flip-flop's asynchronous load of a bit had no block for the data that changes while its control is held, as one of a whole name has. Test: translate-reads.
- **VHDL to Verilog: a signal given by a process and by an assignment, some bits each (#11690):** it was a `reg` with an `assign`, which Verilog refuses. The process's bits come from a reg of its own. An instance's output beside a process was the same fault, and is corrected the same way. Tests: translate-reads, translate-instance-outputs.
