----------------------------------------------------------------------------------
-- Silinx example (reaction-chip): two 7-segment digits on seven segments' pins and one more, `digit`, that says which of
-- the two is lit: the units at '0', the tens at '1', each for REFRESH clock cycles, so both seem lit at once. The segments
-- are active high; seg(0) is segment a ... seg(6) is g.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity display is
    Generic ( REFRESH : integer := 125_000 );      -- 2.5 ms at 50 MHz
    Port ( clk   : in  STD_LOGIC;
           rst   : in  STD_LOGIC;
           tens  : in  STD_LOGIC_VECTOR (3 downto 0);     -- 0-9 a digit, 14 a dash, 15 blank
           ones  : in  STD_LOGIC_VECTOR (3 downto 0);
           seg   : out STD_LOGIC_VECTOR (6 downto 0);
           digit : out STD_LOGIC );
end display;

architecture Behavioral of display is
    signal count : integer range 0 to REFRESH - 1;
    signal sel   : STD_LOGIC;
    signal d     : STD_LOGIC_VECTOR (3 downto 0);
begin
    process (clk)
    begin
        if rising_edge(clk) then
            if rst = '1' then
                count <= 0;
                sel   <= '0';
            elsif count = REFRESH - 1 then
                count <= 0;
                sel   <= not sel;
            else
                count <= count + 1;
            end if;
        end if;
    end process;

    digit <= sel;
    d     <= tens when sel = '1' else ones;

    with d select seg <=                   -- gfedcba
        "0111111" when "0000",
        "0000110" when "0001",
        "1011011" when "0010",
        "1001111" when "0011",
        "1100110" when "0100",
        "1101101" when "0101",
        "1111101" when "0110",
        "0000111" when "0111",
        "1111111" when "1000",
        "1101111" when "1001",
        "1000000" when "1110",             -- a dash
        "0000000" when others;             -- blank
end Behavioral;
