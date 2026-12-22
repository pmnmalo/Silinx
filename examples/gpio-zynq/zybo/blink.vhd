-- Silinx example gpio-zynq (#9245): the Zybo Z7's programmable logic beside its processing system's program (ps/main.c),
-- which reads SW0 and drives LD0 through the PL, over the PS's EMIO lines 1 and 0 (the device's Properties). This module
-- does neither: it blinks LD3 about once a second from the board's 125 MHz clock. Silinx writes the PL's top (the PS7, its
-- EMIO lines on their pins, this module).
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity blink is
  port (
    clk : in  std_logic;
    led : out std_logic
  );
end entity;

architecture rtl of blink is
  signal count : unsigned(26 downto 0) := (others => '0');
begin
  process (clk)
  begin
    if rising_edge(clk) then
      count <= count + 1;
    end if;
  end process;

  led <= std_logic(count(26));
end architecture;
