----------------------------------------------------------------------------------
-- adc_xadc: the adc-xadc example's FPGA module, a Basys 3 reading a potentiometer with its XADC
--   vauxp6, vauxn6 : from the JXADC header (JXADC1, JXADC7): the XADC's auxiliary input VAUX6, the wiper's voltage
--                    against GND (its unipolar range: 0 to 1 V, hence the 24 kOhm resistor above the 10 kOhm pot)
--   an, seg        : the four displays: the 12-bit code in hexadecimal (0 then three digits)
--   LD14..LD0      : a bar of the code's top 4 bits (LDk lit while they are above k)
-- The XADC converts VAUX6 again and again (single channel, continuous: INIT_41 3F0Fh, INIT_40 0016h, its channel 22;
-- ADCCLK DCLK / 4, INIT_42 0400h: a conversion every 26 ADCCLK cycles, about 1 us). At each end of conversion (EOC) a
-- DRP read of its channel's status register, its code in DO's top 12 bits, kept. The displays are multiplexed, each
-- lit for a quarter of 2^18 clk periods (2.6 ms).
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;
library UNISIM;
use UNISIM.VCOMPONENTS.ALL;

entity adc_xadc is
  port (clk : in std_logic;
        vauxp6, vauxn6 : in std_logic;
        led : out std_logic_vector(15 downto 0);
        seg : out std_logic_vector(6 downto 0);
        dp : out std_logic;
        an : out std_logic_vector(3 downto 0));
end adc_xadc;

architecture rtl of adc_xadc is
  signal eoc, drdy, den : std_logic := '0';
  signal channel : std_logic_vector(4 downto 0);
  signal daddr : std_logic_vector(6 downto 0);
  signal do_r : std_logic_vector(15 downto 0);
  signal code : std_logic_vector(11 downto 0) := (others => '0');
  signal scan : unsigned(17 downto 0) := (others => '0');
  signal digit : std_logic_vector(3 downto 0);
begin
  -- the XADC: VAUX6 converted continuously; its result read on the DRP at each EOC
  daddr <= "00" & channel;
  adc : XADC
    generic map (INIT_40 => X"0016", INIT_41 => X"3F0F", INIT_42 => X"0400")
    port map (DCLK => clk, RESET => '0', DEN => den, DWE => '0', DADDR => daddr, DI => (others => '0'), DO => do_r, DRDY => drdy,
              CHANNEL => channel, EOC => eoc, EOS => open, VP => '0', VN => '0',
              VAUXP => (6 => vauxp6, others => '0'), VAUXN => (6 => vauxn6, others => '0'),
              CONVST => '0', CONVSTCLK => '0', ALM => open, OT => open, BUSY => open, MUXADDR => open,
              JTAGBUSY => open, JTAGLOCKED => open, JTAGMODIFIED => open);
  process (clk)
  begin
    if rising_edge(clk) then
      den <= eoc;
      if drdy = '1' then code <= do_r(15 downto 4); end if;
    end if;
  end process;

  -- the bar: LDk lit while the code's top 4 bits are above k
  bar : for k in 0 to 15 generate
    led(k) <= '1' when unsigned(code(11 downto 8)) > k else '0';
  end generate;

  -- the displays: AN3 (the left one) a 0, AN2..AN0 the code's three hexadecimal digits
  process (clk)
  begin
    if rising_edge(clk) then
      scan <= scan + 1;
    end if;
  end process;
  with scan(17 downto 16) select
    digit <= code(3 downto 0) when "00",
             code(7 downto 4) when "01",
             code(11 downto 8) when "10",
             "0000" when others;
  with scan(17 downto 16) select
    an <= "1110" when "00",
          "1101" when "01",
          "1011" when "10",
          "0111" when others;
  -- (seg(0) is a, seg(6) is g; a segment lit at 0)
  with digit select
    seg <= "1000000" when "0000", "1111001" when "0001", "0100100" when "0010", "0110000" when "0011",
           "0011001" when "0100", "0010010" when "0101", "0000010" when "0110", "1111000" when "0111",
           "0000000" when "1000", "0010000" when "1001", "0001000" when "1010", "0000011" when "1011",
           "1000110" when "1100", "0100001" when "1101", "0000110" when "1110", "0001110" when others;
  dp <= '1';
end rtl;
