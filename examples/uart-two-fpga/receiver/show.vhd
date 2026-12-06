----------------------------------------------------------------------------------
-- Silinx example (uart-two-fpga): the receiving board. Each byte that comes in on rx (8N1, BAUD)
-- is shown: on the LEDs, and on the display as two hexadecimal digits (right) after the count of
-- bytes received (left). Its UART receiver and its display are the project's Library modules
-- (lib/uart_rx.vhd, lib/sevenseg.vhd), the same files the sending board uses.
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity show is
    Generic ( CLK_HZ  : integer := 50_000_000;     -- the board's clock, in Hz (50 MHz on the Basys2 / Nexys2)
              BAUD    : integer := 9600;
              REFRESH : integer := 0;              -- display: cycles per digit (1 ms): 0 for CLK_HZ / 1000
              AN_LOW  : boolean := true );         -- true: the board's digit enables light a digit at '0'
    Port ( clk : in  STD_LOGIC;                  -- the board's clock (CLK_HZ)
           rx  : in  STD_LOGIC;
           led : out STD_LOGIC_VECTOR (7 downto 0);
           seg : out STD_LOGIC_VECTOR (6 downto 0);
           dp  : out STD_LOGIC;
           an  : out STD_LOGIC_VECTOR (3 downto 0) );
end show;

architecture Behavioral of show is
    function or_else (given, derived : integer) return integer is
    begin
        if given /= 0 then return given; else return derived; end if;
    end function;
    constant REFRESH_N : integer := or_else(REFRESH, CLK_HZ / 1000);
    constant BIT_T : integer := CLK_HZ / BAUD;    -- clock cycles a bit

    signal rx_data  : STD_LOGIC_VECTOR (7 downto 0);
    signal rx_valid : STD_LOGIC;
    signal last     : STD_LOGIC_VECTOR (7 downto 0) := (others => '0');
    signal count    : UNSIGNED (7 downto 0) := (others => '0');
    signal digits   : STD_LOGIC_VECTOR (15 downto 0);
begin
    receiver : entity work.uart_rx
        generic map ( BIT_T => BIT_T )
        port map ( clk => clk, rx => rx, data => rx_data, valid => rx_valid );

    process (clk)
    begin
        if rising_edge(clk) then
            if rx_valid = '1' then
                last <= rx_data;
                count <= count + 1;
            end if;
        end if;
    end process;

    led <= last;
    digits <= std_logic_vector(count) & last;

    display : entity work.sevenseg
        generic map ( REFRESH => REFRESH_N, AN_LOW => AN_LOW )
        port map ( clk => clk, digits => digits, points => "0100",
                   seg => seg, dp => dp, an => an );
end Behavioral;
