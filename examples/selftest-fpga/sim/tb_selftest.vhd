----------------------------------------------------------------------------------
-- Test bench for selftest: fast generics (a step of 40 clock cycles, 2 cycles per display digit). Reads the LEDs
-- and the display's segments, digit by digit, as a person checking the board would: the switches on the LEDs and
-- in hexadecimal (mode 0), everything lit (mode 1), the walk of one LED and one segment at a time over all 32
-- segments (mode 2), the count of the four digits from 0 to F with the LEDs blinking (mode 3), then back to mode 0.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity tb_selftest is
end tb_selftest;

architecture behavior of tb_selftest is
    constant clk_period : time := 20 ns;
    signal clk : STD_LOGIC := '0';
    signal sw  : STD_LOGIC_VECTOR (7 downto 0) := x"A5";
    signal btn : STD_LOGIC_VECTOR (3 downto 0) := "0000";
    signal led : STD_LOGIC_VECTOR (7 downto 0);
    signal seg : STD_LOGIC_VECTOR (6 downto 0);
    signal dp  : STD_LOGIC;
    signal an  : STD_LOGIC_VECTOR (3 downto 0);

    -- a hexadecimal digit's segments, g .. a, as lit ('1'), each written out
    type glyphs is array (0 to 15) of STD_LOGIC_VECTOR (6 downto 0);
    constant HEX : glyphs := (
        "0111111", "0000110", "1011011", "1001111", "1100110", "1101101", "1111101", "0000111",   -- 0 .. 7
        "1111111", "1101111", "1110111", "1111100", "0111001", "1011110", "1111001", "1110001" ); -- 8 .. F
begin
    uut: entity work.selftest
        generic map ( TICK => 40, REFRESH => 2, BTN_LOW => false, SW_LOW => false, LED_LOW => false, AN_LOW => true )
        port map ( clk => clk, sw => sw, btn => btn, led => led, seg => seg, dp => dp, an => an );

    clk <= not clk after clk_period / 2;

    stim: process
        variable errors : integer := 0;
        variable shown  : STD_LOGIC_VECTOR (31 downto 0);
        variable want   : STD_LOGIC_VECTOR (31 downto 0);
        variable leds   : STD_LOGIC_VECTOR (7 downto 0);

        procedure press (b : integer) is
        begin
            btn(b) <= '1'; wait for clk_period * 4;
            btn(b) <= '0'; wait for clk_period * 3;
        end procedure;

        -- the display's four digits as lit, digit 3 .. digit 0: its decimal point and segments g .. a, '1' lit
        procedure read_display (value : out STD_LOGIC_VECTOR (31 downto 0)) is
        begin
            for i in 0 to 3 loop
                wait until rising_edge(clk) and an = not std_logic_vector(to_unsigned(2 ** i, 4)) for clk_period * 20;
                wait for 1 ns;
                value(8 * i + 7) := not dp;
                value(8 * i + 6 downto 8 * i) := not seg;
            end loop;
        end procedure;

        procedure check (what : string; got, expected : STD_LOGIC_VECTOR) is
        begin
            if got /= expected then
                report what & ": " & integer'image(to_integer(unsigned(got))) & ", expected "
                    & integer'image(to_integer(unsigned(expected))) severity error;
                errors := errors + 1;
            end if;
        end procedure;

        procedure next_step is
        begin
            wait on led for clk_period * 60;
            wait until rising_edge(clk);
        end procedure;
    begin
        -- mode 0 (from the start): the switches on the LEDs and on the right two digits
        wait for clk_period * 10;
        check("mode 0: the LEDs", led, x"A5");
        read_display(shown);
        check("mode 0: the display", shown, x"0000" & '0' & HEX(10) & '0' & HEX(5));
        sw <= x"3C";
        wait for clk_period * 4;
        check("mode 0: the LEDs follow the switches", led, x"3C");
        read_display(shown);
        check("mode 0: the display follows the switches", shown, x"0000" & '0' & HEX(3) & '0' & HEX(12));

        -- mode 1: everything lit
        press(1);
        check("mode 1: the LEDs", led, x"FF");
        read_display(shown);
        check("mode 1: the display", shown, x"FFFFFFFF");

        -- mode 2: one LED and one segment at a time, segment k of 32 (digit k / 8: a .. g, the point)
        press(2);
        for k in 0 to 31 loop
            if k > 0 then next_step; end if;
            check("mode 2: the LEDs at step " & integer'image(k), led, std_logic_vector(to_unsigned(2 ** (k mod 8), 8)));
            read_display(shown);
            want := (others => '0');
            want(k) := '1';
            check("mode 2: the display at step " & integer'image(k), shown, want);
        end loop;

        -- mode 3: the four digits count together, the LEDs blink; 0 to F, and on again from 0
        press(3);
        for k in 0 to 17 loop
            if k > 0 then next_step; end if;
            if k mod 2 = 0 then leds := "01010101"; else leds := "10101010"; end if;
            check("mode 3: the LEDs at step " & integer'image(k), led, leds);
            read_display(shown);
            check("mode 3: the display at step " & integer'image(k), shown,
                  '0' & HEX(k mod 16) & '0' & HEX(k mod 16) & '0' & HEX(k mod 16) & '0' & HEX(k mod 16));
        end loop;

        -- back to mode 0
        press(0);
        check("back to mode 0: the LEDs", led, x"3C");

        if errors = 0 then
            report "Simulation finished OK" severity note;
        else
            report "ERROR: " & integer'image(errors) & " check(s) failed" severity error;
        end if;
        wait;
    end process;
end behavior;
