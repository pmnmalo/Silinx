In short:

- **Chips and VHDL sources in Verilog:** a counter's asynchronous load follows its data while it is held (74190, 74192,
  74196, 74197, 4029, 4510, 4021), and a set and a clear released one after the other leave the right value (4013, 4027,
  7478, 74109, 74114, 74290), as in VHDL.

In detail:

- **A flip-flop's asynchronous controls translated from VHDL to Verilog (#9692):** the always block runs at the controls'
  edges, so a load's data changed while it was held, and a control released while another was still held, were missed in
  simulation. A second always block, on the process's own sensitivity list, follows them between `// synthesis
  translate_off` and `translate_on`: the synthesis reads what it read. One control that gives a constant has none.
- **The design checks and `translate_off` (#9692):** a process between `synthesis translate_off` and `translate_on` gives no
  latch, multiple driver or assignment warning: it is not synthesized.
