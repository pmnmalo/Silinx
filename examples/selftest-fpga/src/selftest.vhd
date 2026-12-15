----------------------------------------------------------------------------------
-- Silinx example: selftest, a test of the board itself: its switches, its LEDs, its 7-segment display and its
-- buttons, each made to show that it works, so that a board can be checked before a class uses it.
--   BTN0 : mode 0, the switches (the mode it starts in): each switch on its LED (SW7..SW0 on LD7..LD0), and their
--          value in hexadecimal on the display's right two digits
--   BTN1 : mode 1, all on: every LED, and every segment and decimal point of the four digits (an 8 and its point on each)
--   BTN2 : mode 2, the walk: one LED lit at a time, LD0 to LD7, and one segment lit at a time, a to g then the
--          decimal point, on the right digit, then on the next one... to the left digit (32 steps)
--   BTN3 : mode 3, the count: the four digits count 0 to F together, the LEDs blink (LD0, LD2... then LD1, LD3...)
-- A step lasts a quarter of a second; the walk and the count start again from their first step when the button
-- is released. A switch whose LED does not follow it, an LED that stays dark in modes 1 and 2, a segment dark in
-- mode 1 or lit out of its turn in mode 2, a digit that does not count in mode 3: the part to look at.
-- The design: the inputs synchronised to the clock, the mode, the step counter, the display's patterns (this file)
-- and the display (display.vhd), which takes each digit's segments.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity selftest is
    Generic ( CLK_HZ  : integer := 50_000_000;     -- the board's clock, in Hz (50 MHz on the Basys2 / Nexys2)
              TICK    : integer := 0;              -- clock cycles per step: 0 for CLK_HZ / 4 (a quarter of a second)
              REFRESH : integer := 0;              -- display: cycles per digit (1 ms): 0 for CLK_HZ / 1000
              BTN_LOW : boolean := false;          -- true: the board's buttons read '0' when pressed
              SW_LOW  : boolean := false;          -- true: the board's switches read '0' when on
              LED_LOW : boolean := false;          -- true: the board's LEDs light at '0'
              AN_LOW  : boolean := true );         -- true: the board's digit enables light a digit at '0'
    Port ( clk : in  STD_LOGIC;                  -- the board's clock (CLK_HZ)
           sw  : in  STD_LOGIC_VECTOR (7 downto 0);
           btn : in  STD_LOGIC_VECTOR (3 downto 0);
           led : out STD_LOGIC_VECTOR (7 downto 0);
           seg : out STD_LOGIC_VECTOR (6 downto 0);
           dp  : out STD_LOGIC;
           an  : out STD_LOGIC_VECTOR (3 downto 0) );
end selftest;

architecture Behavioral of selftest is
    -- the timing in clock cycles: a generic given (the test bench's), else (0) from the board's clock
    function or_else (given, derived : integer) return integer is
    begin
        if given /= 0 then return given; else return derived; end if;
    end function;
    constant TICK_N    : integer := or_else(TICK, CLK_HZ / 4);
    constant REFRESH_N : integer := or_else(REFRESH, CLK_HZ / 1000);
    -- a hexadecimal digit's segments, g .. a ('1': lit)
    function hex (v : STD_LOGIC_VECTOR (3 downto 0)) return STD_LOGIC_VECTOR is
    begin
        case v is
            when "0000" => return "0111111";
            when "0001" => return "0000110";
            when "0010" => return "1011011";
            when "0011" => return "1001111";
            when "0100" => return "1100110";
            when "0101" => return "1101101";
            when "0110" => return "1111101";
            when "0111" => return "0000111";
            when "1000" => return "1111111";
            when "1001" => return "1101111";
            when "1010" => return "1110111";
            when "1011" => return "1111100";
            when "1100" => return "0111001";
            when "1101" => return "1011110";
            when "1110" => return "1111001";
            when others => return "1110001";
        end case;
    end function;
    -- the buttons and switches as '1' when pressed or on, whatever the board's level, synchronised to the clock
    signal btnOn, btnSync : STD_LOGIC_VECTOR (3 downto 0) := "0000";
    signal swOn, swSync   : STD_LOGIC_VECTOR (7 downto 0) := (others => '0');
    signal mode    : UNSIGNED (1 downto 0) := "00";
    -- (XST makes it a state machine of four one-hot states and trims the count's, left to "when others" below: its one
    -- warning, Xst:2677 on mode_3, expected on the Spartan-3E and Spartan-3A, #8431)
    signal count   : integer range 0 to TICK_N - 1 := 0;
    signal step    : UNSIGNED (4 downto 0) := (others => '0');
    signal blink   : STD_LOGIC_VECTOR (7 downto 0);
    signal pattern : STD_LOGIC_VECTOR (31 downto 0);
begin
    btnOn <= not btn when BTN_LOW else btn;
    swOn  <= not sw when SW_LOW else sw;

    process (clk)
    begin
        if rising_edge(clk) then
            btnSync <= btnOn;
            swSync  <= swOn;
            -- a button chooses its mode; while one is pressed, the steps wait at the first
            if btnSync(0) = '1' then mode <= "00";
            elsif btnSync(1) = '1' then mode <= "01";
            elsif btnSync(2) = '1' then mode <= "10";
            elsif btnSync(3) = '1' then mode <= "11";
            end if;
            if btnSync /= "0000" then
                count <= 0;
                step  <= (others => '0');
            elsif count = TICK_N - 1 then
                count <= 0;
                step  <= step + 1;
            else
                count <= count + 1;
            end if;
        end if;
    end process;

    blink <= "01010101" when step(0) = '0' else "10101010";
    -- the LEDs at the board's level: as they are, or inverted, lit at '0' (LED_LOW)
    ledHigh: if not LED_LOW generate
        with mode select led <=
            swSync when "00",
            (others => '1') when "01",
            std_logic_vector(shift_left(to_unsigned(1, 8), to_integer(step(2 downto 0)))) when "10",
            blink when others;
    end generate;
    ledLow: if LED_LOW generate
        with mode select led <=
            not swSync when "00",
            (others => '0') when "01",
            not std_logic_vector(shift_left(to_unsigned(1, 8), to_integer(step(2 downto 0)))) when "10",
            not blink when others;
    end generate;

    -- the display: the switches in hexadecimal; every segment; one segment, the step's (digit step / 8, segment
    -- step mod 8); the step's hexadecimal digit on the four
    with mode select pattern <=
        x"0000" & '0' & hex(swSync(7 downto 4)) & '0' & hex(swSync(3 downto 0)) when "00",
        (others => '1') when "01",
        std_logic_vector(shift_left(to_unsigned(1, 32), to_integer(step))) when "10",
        '0' & hex(std_logic_vector(step(3 downto 0))) & '0' & hex(std_logic_vector(step(3 downto 0)))
            & '0' & hex(std_logic_vector(step(3 downto 0))) & '0' & hex(std_logic_vector(step(3 downto 0))) when others;

    u_display : entity work.display
        generic map ( REFRESH => REFRESH_N, AN_LOW => AN_LOW )
        port map ( clk => clk, pattern => pattern, seg => seg, dp => dp, an => an );
end Behavioral;
