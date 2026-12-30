In detail:

- **VHDL to Verilog: an output with an initial value that nothing else drives is an `assign` (#11691):** `y : out std_logic_vector(3 downto 0) := "1010"` was `output reg [3:0] y = 4'b1010`, whose value ISE's XST loses for the Spartan-3E. It is `assign y = 4'b1010;`, which both of its front ends build. Test: translate-initial.
