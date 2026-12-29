----------------------------------------------------------------------------------
-- Silinx example (reaction-chip): a reaction timer made to be a chip, not only an FPGA's design. Press the button, wait
-- for the lamp, press again: the display shows the hundredths of a second you took.
--   * every register is set by rst: a chip has no configuration that loads initial values, so none is written here
--   * no FPGA primitive and no memory, one clock, one reset
--   * 3 inputs and 9 outputs: they fit in Tiny Tapeout's pins
-- Check for a Chip accepts it; Export Project writes it for LibreLane and for Tiny Tapeout.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity reaction is
    Generic ( TICK    : integer := 500_000;        -- the clock cycles of a hundredth of a second: 50 MHz
              REFRESH : integer := 125_000 );      -- those each digit is lit for
    Port ( clk   : in  STD_LOGIC;
           rst   : in  STD_LOGIC;                  -- active high, in step with the clock
           btn   : in  STD_LOGIC;                  -- high while pressed
           seg   : out STD_LOGIC_VECTOR (6 downto 0);     -- the segments, gfedcba, active high
           lamp  : out STD_LOGIC;                  -- lit: press now
           digit : out STD_LOGIC );                -- the digit lit: '0' the units, '1' the tens
end reaction;

architecture Structural of reaction is
    signal beat_i, press : STD_LOGIC;
    signal tens, ones    : STD_LOGIC_VECTOR (3 downto 0);
begin
    u_button : entity work.button
        port map ( clk => clk, rst => rst, beat => beat_i, btn => btn, press => press );
    u_timer : entity work.timer
        generic map ( TICK => TICK )
        port map ( clk => clk, rst => rst, press => press, beat => beat_i, lamp => lamp, tens => tens, ones => ones );
    u_display : entity work.display
        generic map ( REFRESH => REFRESH )
        port map ( clk => clk, rst => rst, tens => tens, ones => ones, seg => seg, digit => digit );
end Structural;
