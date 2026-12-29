----------------------------------------------------------------------------------
-- Silinx example (reaction-chip): the game. A press starts a wait of 1 to 3.55 s, its length chosen by when the button
-- was pressed; then the lamp lights and the hundredths of a second are counted, 99 at most, until the next
-- press. A press before the lamp is too early: two dashes. Any press after that starts again.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity timer is
    Generic ( TICK : integer := 500_000 );         -- the clock cycles of a hundredth of a second: 50 MHz
    Port ( clk   : in  STD_LOGIC;
           rst   : in  STD_LOGIC;
           press : in  STD_LOGIC;
           beat  : out STD_LOGIC;                  -- one clock cycle every hundredth of a second
           lamp  : out STD_LOGIC;
           tens  : out STD_LOGIC_VECTOR (3 downto 0);     -- 0-9 a digit, 14 a dash, 15 blank
           ones  : out STD_LOGIC_VECTOR (3 downto 0) );
end timer;

architecture Behavioral of timer is
    type state_t is (IDLE, WAITING, TIMING, DONE, EARLY);
    signal state   : state_t;
    signal count   : integer range 0 to TICK - 1;
    signal beat_i  : STD_LOGIC;
    signal chance  : UNSIGNED (7 downto 0);        -- counts all the time: nobody presses at a chosen value of it
    signal left    : UNSIGNED (8 downto 0);        -- the ticks left to wait
    signal t, u    : UNSIGNED (3 downto 0);        -- the time, in decimal
begin
    process (clk)
    begin
        if rising_edge(clk) then
            if rst = '1' then
                state  <= IDLE;
                count  <= 0;
                beat_i <= '0';
                chance <= (others => '0');
                left   <= (others => '0');
                t      <= (others => '0');
                u      <= (others => '0');
            else
                chance <= chance + 1;
                beat_i <= '0';
                if count = TICK - 1 then
                    count  <= 0;
                    beat_i <= '1';
                else
                    count <= count + 1;
                end if;

                case state is
                    when WAITING =>
                        if press = '1' then
                            state <= EARLY;
                        elsif beat_i = '1' then
                            if left = 0 then state <= TIMING; else left <= left - 1; end if;
                        end if;
                    when TIMING =>
                        if press = '1' then
                            state <= DONE;
                        elsif beat_i = '1' then
                            if u /= 9 then
                                u <= u + 1;
                            elsif t /= 9 then
                                u <= (others => '0');
                                t <= t + 1;
                            else
                                state <= DONE;             -- 99: too slow
                            end if;
                        end if;
                    when others =>                         -- IDLE, DONE, EARLY
                        if press = '1' then
                            state <= WAITING;
                            left  <= to_unsigned(99, 9) + chance;
                            t     <= (others => '0');
                            u     <= (others => '0');
                        end if;
                end case;
            end if;
        end if;
    end process;

    beat <= beat_i;
    lamp <= '1' when state = TIMING else '0';
    tens <= "1111" when state = WAITING else "1110" when state = EARLY else STD_LOGIC_VECTOR(t);
    ones <= "1111" when state = WAITING else "1110" when state = EARLY else STD_LOGIC_VECTOR(u);
end Behavioral;
