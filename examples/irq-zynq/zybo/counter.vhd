-- Silinx example irq-zynq (#4692): the Zybo Z7's programmable logic interrupts its processing system's program
-- (ps/main.c). As in regs-zynq, the Cortex-A9 writes `period` (FCLK0's clocks per step) and `enable` through a register
-- map on AXI4-Lite (cnt_regs.regs.json); here each step of the count also raises `tick`, the map's interrupt, on the
-- PS's IRQ_F2P[0]. It stays high until the program strobes `ack`. LD0 to LD3 show the count's low four bits. Its clk is
-- FCLK_CLK0: Silinx writes the PL's top (the PS7, its M_AXI_GP0 on the map's slave, this module).
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity counter is
  port (
    clk    : in  std_logic;
    enable : in  std_logic;
    period : in  std_logic_vector(31 downto 0);
    ack    : in  std_logic;
    ack_wr : in  std_logic;
    count  : out std_logic_vector(15 downto 0);
    tick   : out std_logic;
    led    : out std_logic_vector(3 downto 0)
  );
end entity;

architecture rtl of counter is
  signal ticks : unsigned(31 downto 0) := (others => '0');
  signal c     : unsigned(15 downto 0) := (others => '0');
  signal t     : std_logic := '0';
begin
  process (clk)
  begin
    if rising_edge(clk) then
      if ack_wr = '1' and ack = '1' then
        t <= '0';
      end if;
      if enable = '1' then
        if ticks + 1 >= unsigned(period) then
          ticks <= (others => '0');
          c <= c + 1;
          t <= '1';              -- (a step at the clock of the ack: a new request)
        else
          ticks <= ticks + 1;
        end if;
      end if;
    end if;
  end process;

  count <= std_logic_vector(c);
  tick <= t;
  led <= std_logic_vector(c(3 downto 0));
end architecture;
