library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity uart_tx is
  generic (DIV : integer := 434);
  port (clk, rst, start : in std_logic; data : in std_logic_vector(7 downto 0); tx, busy : out std_logic);
end entity;

architecture rtl of uart_tx is
  type phase_t is (READY, HEAD, BODY_BITS, TAIL);
  signal phase : phase_t := READY;
  signal clocks : unsigned(12 downto 0) := (others => '0');
  signal nbit : integer range 0 to 7 := 0;
  signal shreg : std_logic_vector(7 downto 0) := (others => '0');
begin
  -- a state machine of one process, the outputs registered in it
  main : process (clk)
  begin
    if rising_edge(clk) then
      if rst = '1' then
        phase <= READY;
        tx <= '1';
        busy <= '0';
      else
        case phase is
          when READY =>
            tx <= '1';
            busy <= '0';
            clocks <= (others => '0');
            nbit <= 0;
            if start = '1' then
              shreg <= data;
              busy <= '1';
              phase <= HEAD;
            end if;
          when HEAD =>
            tx <= '0';
            if clocks < DIV - 1 then
              clocks <= clocks + 1;
            else
              clocks <= (others => '0');
              phase <= BODY_BITS;
            end if;
          when BODY_BITS =>
            tx <= shreg(0);
            if clocks < DIV - 1 then
              clocks <= clocks + 1;
            else
              clocks <= (others => '0');
              shreg <= '0' & shreg(7 downto 1);
              if nbit = 7 then
                phase <= TAIL;
              else
                nbit <= nbit + 1;
              end if;
            end if;
          when TAIL =>
            tx <= '1';
            if clocks < DIV - 1 then
              clocks <= clocks + 1;
            else
              phase <= READY;
            end if;
        end case;
      end if;
    end if;
  end process;
end architecture;
