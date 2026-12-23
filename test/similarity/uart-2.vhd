library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

-- the whole frame in a shift register of ten bits
entity uart_tx is
  generic (DIV : integer := 434);
  port (clk, rst, start : in std_logic; data : in std_logic_vector(7 downto 0); tx, busy : out std_logic);
end uart_tx;

architecture shifter of uart_tx is
  signal frame : std_logic_vector(9 downto 0) := (others => '1');
  signal left : integer range 0 to 10 := 0;
  signal wait_cnt : integer range 0 to DIV - 1 := 0;
begin
  tx <= frame(0);
  busy <= '1' when left > 0 else '0';

  send : process (clk) is
  begin
    if rising_edge(clk) then
      if rst = '1' then
        frame <= (others => '1');
        left <= 0;
        wait_cnt <= 0;
      elsif left = 0 then
        if start = '1' then
          frame <= '1' & data & '0';
          left <= 10;
          wait_cnt <= DIV - 1;
        end if;
      elsif wait_cnt > 0 then
        wait_cnt <= wait_cnt - 1;
      else
        frame <= '1' & frame(9 downto 1);
        left <= left - 1;
        wait_cnt <= DIV - 1;
      end if;
    end if;
  end process send;
end shifter;
