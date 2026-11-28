// The HDL editor's Language Templates (ISE's) and a module's instantiation template, without the editor (web/js/editor.js,
// CodeMirror): the page's menus read them at its start, the editor is loaded when a text file is first opened (#5093).
import { cSnippets } from './c-templates.js';

/** A source's Language Templates: an HDL's (SNIPPETS), a C or C++ one's (web/js/c-templates.js, #1855), else none. */
export const snippetsFor = (lang, path) => (lang === 'c' ? cSnippets(path) : SNIPPETS[lang] || null);
// Language templates (ISE "Language Templates"). ${1}/${0} style placeholders: the cursor goes to `$0`.
export const SNIPPETS = {
  vhdl: [
    { name: 'entity', text: 'entity ${name} is\n  port (\n    clk : in  std_logic;\n    rst : in  std_logic;\n    $0\n  );\nend ${name};\n' },
    { name: 'architecture', text: 'architecture Behavioral of ${name} is\nbegin\n  $0\nend Behavioral;\n' },
    { name: 'process (clocked, async reset)', text: 'process (clk, rst)\nbegin\n  if rst = \'1\' then\n    $0\n  elsif rising_edge(clk) then\n    \n  end if;\nend process;\n' },
    { name: 'process (clocked, sync reset)', text: 'process (clk)\nbegin\n  if rising_edge(clk) then\n    if rst = \'1\' then\n      $0\n    else\n      \n    end if;\n  end if;\nend process;\n' },
    { name: 'process (combinational)', text: 'process (all)\nbegin\n  $0\nend process;\n' },
    { name: 'if', text: 'if $0 then\n  \nend if;' },
    { name: 'if-elsif-else', text: 'if $0 then\n  \nelsif  then\n  \nelse\n  \nend if;' },
    { name: 'case', text: 'case $0 is\n  when "00" =>\n    \n  when others =>\n    null;\nend case;' },
    { name: 'for loop', text: 'for i in 0 to $0 loop\n  \nend loop;' },
    { name: 'with select', text: 'with $0 select\n  y <= "00" when "00",\n       "11" when others;' },
    { name: 'when else', text: 'y <= a when $0 else b;' },
    { name: 'signal', text: 'signal $0 : std_logic_vector(7 downto 0) := (others => \'0\');' },
    { name: 'FSM (enum + 2 processes)', text: 'type state_t is (IDLE, RUN, DONE);\nsignal state, next_state : state_t := IDLE;\n\n-- state register\nprocess (clk)\nbegin\n  if rising_edge(clk) then\n    if rst = \'1\' then state <= IDLE; else state <= next_state; end if;\n  end if;\nend process;\n\n-- next state logic\nprocess (all)\nbegin\n  next_state <= state;\n  case state is\n    when IDLE => $0\n    when RUN  => \n    when DONE => next_state <= IDLE;\n  end case;\nend process;\n' },
    { name: 'counter', text: 'signal cnt : unsigned(7 downto 0) := (others => \'0\');\n\nprocess (clk)\nbegin\n  if rising_edge(clk) then\n    if rst = \'1\' then\n      cnt <= (others => \'0\');\n    else\n      cnt <= cnt + 1;\n    end if;\n  end if;\nend process;$0' },
    { name: 'component instantiation', text: 'u0 : entity work.${name}\n  port map (\n    $0\n  );' },
    { name: 'clock process (testbench)', text: 'clk_process : process\nbegin\n  clk <= \'0\'; wait for CLK_PERIOD/2;\n  clk <= \'1\'; wait for CLK_PERIOD/2;\nend process;$0' },
    { name: 'assert', text: 'assert $0 report "message" severity error;' },
    { name: 'report', text: 'report "$0" severity note;' },
    { name: 'libraries', text: 'library ieee;\nuse ieee.std_logic_1164.all;\nuse ieee.numeric_std.all;\n$0' },
  ],
  verilog: [
    { name: 'module', text: 'module ${name} (\n  input  wire clk,\n  input  wire rst,\n  $0\n);\n\nendmodule\n' },
    { name: 'always (clocked, async reset)', text: 'always @(posedge clk or posedge rst) begin\n  if (rst) begin\n    $0\n  end else begin\n    \n  end\nend' },
    { name: 'always (clocked)', text: 'always @(posedge clk) begin\n  $0\nend' },
    { name: 'always (combinational)', text: 'always @(*) begin\n  $0\nend' },
    { name: 'assign', text: 'assign $0 = ;' },
    { name: 'if-else', text: 'if ($0) begin\n  \nend else begin\n  \nend' },
    { name: 'case', text: 'case ($0)\n  2\'b00: ;\n  default: ;\nendcase' },
    { name: 'for loop', text: 'for (i = 0; i < $0; i = i + 1) begin\n  \nend' },
    { name: 'FSM (localparam + 2 always)', text: 'localparam IDLE = 2\'d0, RUN = 2\'d1, DONE = 2\'d2;\nreg [1:0] state, next_state;\n\nalways @(posedge clk)\n  if (rst) state <= IDLE; else state <= next_state;\n\nalways @(*) begin\n  next_state = state;\n  case (state)\n    IDLE: $0\n    RUN:  ;\n    DONE: next_state = IDLE;\n    default: next_state = IDLE;\n  endcase\nend\n' },
    { name: 'counter', text: 'reg [7:0] cnt;\nalways @(posedge clk)\n  if (rst) cnt <= 8\'d0;\n  else     cnt <= cnt + 1\'b1;$0' },
    { name: 'generate for', text: 'genvar i;\ngenerate\n  for (i = 0; i < $0; i = i + 1) begin : gen\n    \n  end\nendgenerate' },
    { name: 'instantiation', text: '${name} u0 (\n  $0\n);' },
    { name: 'initial (testbench)', text: 'initial begin\n  $0\n  #100;\n  $finish;\nend' },
    { name: 'clock (testbench)', text: 'always #5 clk = ~clk;$0' },
    { name: 'display', text: '$display("t=%0t  $0", $time);' },
    { name: 'function', text: 'function [7:0] $0;\n  input [7:0] x;\n  begin\n    \n  end\nendfunction' },
  ],
};

// Instantiation template for a module (used by completion and Instantiate module).
export function instTemplate(m, lang) {
  const ports = m.portList || [];
  const params = m.paramList || [];
  if (lang === 'vhdl') {
    let s = `u_${m.name} : entity work.${m.name}\n`;
    if (params.length) s += `  generic map (\n${params.map(p => `    ${p} => ${p}`).join(',\n')}\n  )\n`;
    s += `  port map (\n${ports.map(p => `    ${p.name.padEnd(8)} => ${p.name}`).join(',\n')}\n  );`;
    return s;
  }
  let s = m.name;
  if (params.length) s += ` #(\n${params.map(p => `  .${p}(${p})`).join(',\n')}\n)`;
  s += ` u_${m.name} (\n${ports.map(p => `  .${p.name.padEnd(8)}(${p.name})`).join(',\n')}\n);`;
  return s;
}
