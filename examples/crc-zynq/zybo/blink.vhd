-- Silinx example crc-zynq (#9246): the Zybo Z7's programmable logic beside its processing system's program (ps/main.c),
-- whose function crc_byte can be moved into the PL. This module has no part in it: it blinks LD3 about once a second from
-- the board's 125 MHz clock. Once the function is in the PL, Silinx writes the PL's top (the PS7, the function's
-- hardware and its registers, this module).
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
