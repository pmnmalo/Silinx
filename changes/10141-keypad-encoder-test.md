In detail:

- **The keypad encoder's test (#10141):** it loads the VHDL to Verilog translator before it makes its circuit's Verilog, as the
  other chips' tests do since the translator is loaded on first use (#10009).
