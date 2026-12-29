----------------------------------------------------------------------------------
-- Silinx example (reaction-chip): a push button that says the instant it is pressed. The button is synchronised to
-- the clock (two flip-flops); `press` is high for one clock cycle at its first contact, with no wait, since the
-- time to it is what is measured. A mechanical button bounces: it must then be seen released for four ticks (30 to 40
-- ms) before another press counts. Every register has a reset: a chip powers up with any value in them.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity button is
    Port ( clk   : in  STD_LOGIC;
           rst   : in  STD_LOGIC;
           beat  : in  STD_LOGIC;                  -- one clock cycle every hundredth of a second
           btn   : in  STD_LOGIC;                  -- the raw button (high while pressed)
           press : out STD_LOGIC );                -- one clock cycle per press
end button;

architecture Behavioral of button is
    signal sync  : STD_LOGIC_VECTOR (1 downto 0);
    signal quiet : integer range 0 to 4;           -- the ticks left to see it released
begin
    process (clk)
    begin
        if rising_edge(clk) then
            press <= '0';
            if rst = '1' then
                sync  <= "00";
                quiet <= 4;
            else
                sync <= sync(0) & btn;
                if sync(1) = '1' then
                    if quiet = 0 then press <= '1'; end if;
                    quiet <= 4;
                elsif beat = '1' and quiet /= 0 then
                    quiet <= quiet - 1;
                end if;
            end if;
        end if;
    end process;
end Behavioral;
