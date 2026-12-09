----------------------------------------------------------------------------------
-- Silinx example (selftest): the 4-digit 7-segment display of the Basys2 / Nexys2, multiplexed: one digit at
-- a time, each for REFRESH clock cycles (1 ms at 50 MHz: the four digits seem lit at once). Unlike the other
-- examples' display, which takes a number per digit, this one takes each digit's segments themselves, so that a
-- self-test can light any of them alone.
--   pattern(8*i+6 .. 8*i) : digit i's segments g .. a ('1': lit); pattern(8*i+7) : its decimal point
--   digit 3 is the left one, digit 0 the right one
-- Segments and decimal point are active low, the anodes at AN_LOW's level (true: low); seg(0) is segment a ...
-- seg(6) is g.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity display is
    Generic ( REFRESH : integer := 50_000;
              AN_LOW  : boolean := true );   -- true: a digit lit by its anode at '0'
    Port ( clk     : in  STD_LOGIC;
           pattern : in  STD_LOGIC_VECTOR (31 downto 0);   -- digit 3 (left) .. digit 0 (right), 8 bits each
           seg     : out STD_LOGIC_VECTOR (6 downto 0);
           dp      : out STD_LOGIC;
           an      : out STD_LOGIC_VECTOR (3 downto 0) );
end display;

architecture Behavioral of display is
    signal count : integer range 0 to REFRESH - 1 := 0;
    signal sel   : UNSIGNED (1 downto 0) := "00";
    signal d     : STD_LOGIC_VECTOR (7 downto 0);
    signal en    : STD_LOGIC_VECTOR (3 downto 0);
begin
    process (clk)
    begin
        if rising_edge(clk) then
            if count = REFRESH - 1 then
                count <= 0;
                sel   <= sel + 1;
            else
                count <= count + 1;
            end if;
        end if;
    end process;

    -- the digit shown now, and its enable ('1': lit)
    with sel select d <=
        pattern(7 downto 0)   when "00",
        pattern(15 downto 8)  when "01",
        pattern(23 downto 16) when "10",
        pattern(31 downto 24) when others;
    with sel select en <=
        "0001" when "00",
        "0010" when "01",
        "0100" when "10",
        "1000" when others;

    seg <= not d(6 downto 0);
    dp  <= not d(7);
    an  <= not en when AN_LOW else en;
end Behavioral;
