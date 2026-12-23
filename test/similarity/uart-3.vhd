library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity uart_tx is
  generic (DIV : integer := 434);
  port (
    clk   : in  std_logic;
    rst   : in  std_logic;
    start : in  std_logic;
    data  : in  std_logic_vector(7 downto 0);
    tx    : out std_logic;
    busy  : out std_logic
  );
end uart_tx;

architecture Behavioral of uart_tx is
  signal running : boolean;
  signal slot : natural range 0 to 9;
begin
  -- one process, its counters variables; a case on the bit being sent
  process (clk, rst)
    variable divider : natural range 0 to DIV;
    variable held : std_logic_vector(7 downto 0);
  begin
    if rst = '1' then
      running <= false; slot <= 0; divider := 0;
      tx <= '1';
    elsif clk'event and clk = '1' then
      if not running then
        tx <= '1';
        if start = '1' then
          held := data; running <= true; divider := 0; slot <= 0;
        end if;
      else
        case slot is
          when 0 => tx <= '0';
          when 1 to 8 => tx <= held(slot - 1);
          when 9 => tx <= '1';
        end case;
        divider := divider + 1;
        if divider = DIV then
          divider := 0;
          if slot = 9 then running <= false; else slot <= slot + 1; end if;
        end if;
      end if;
    end if;
  end process;
  busy <= '1' when running else '0';
end Behavioral;
