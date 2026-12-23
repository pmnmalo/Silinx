library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity baud_gen is
  generic (N : positive);
  port (clk, clear : in std_logic; pulse : out std_logic);
end entity baud_gen;

architecture count_down of baud_gen is
  signal q : natural range 0 to N - 1 := N - 1;
begin
  process
  begin
    wait until rising_edge(clk);
    if clear = '1' or q = 0 then q <= N - 1; else q <= q - 1; end if;
  end process;
  pulse <= '1' when q = 0 and clear = '0' else '0';
end architecture count_down;

library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity uart_tx is
  generic (DIV : integer := 434);
  port (clk, rst, start : in std_logic; data : in std_logic_vector(7 downto 0); tx, busy : out std_logic);
end entity uart_tx;

-- the frame's position counts 0 (idle), 1 (start), 2 to 9 (data), 10 (stop); the output a multiplexer
architecture structure of uart_tx is
  signal position : unsigned(3 downto 0) := "0000";
  signal line : std_logic_vector(15 downto 0);
  signal latched : std_logic_vector(7 downto 0);
  signal stopped, pulse : std_logic;
begin
  timebase : entity work.baud_gen generic map (N => DIV) port map (clk => clk, clear => stopped, pulse => pulse);
  stopped <= '1' when position = 0 else '0';
  busy <= not stopped;
  line <= "11111" & '1' & latched & '0' & '1';
  tx <= line(to_integer(position));

  capture : process (clk)
  begin
    if rising_edge(clk) and stopped = '1' and start = '1' then latched <= data; end if;
  end process;

  advance : process (clk)
  begin
    if rising_edge(clk) then
      if rst = '1' or (pulse = '1' and position = 10) then position <= (others => '0');
      elsif pulse = '1' or (stopped = '1' and start = '1') then position <= position + 1;
      end if;
    end if;
  end process;
end architecture structure;
