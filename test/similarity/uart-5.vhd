library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity uart_tx is
  generic (DIV : integer := 434);
  port (clk, rst, start : in std_logic; data : in std_logic_vector(7 downto 0); tx, busy : out std_logic);
end entity;

architecture fsm of uart_tx is
  -- a state for every bit
  type st is (W, S, B0, B1, B2, B3, B4, B5, B6, B7, P);
  signal now_st : st := W;
  signal ticks : integer := 0;
  signal copy : std_logic_vector(7 downto 0);
begin
  process (clk)
  begin
    if rising_edge(clk) then
      ticks <= ticks + 1;
      if now_st = W then
        ticks <= 0;
        if start = '1' then copy <= data; now_st <= S; end if;
      elsif ticks = DIV - 1 then
        ticks <= 0;
        if now_st = P then now_st <= W; else now_st <= st'succ(now_st); end if;
      end if;
      if rst = '1' then now_st <= W; end if;
    end if;
  end process;

  process (now_st, copy)
  begin
    busy <= '1';
    case now_st is
      when W => tx <= '1'; busy <= '0';
      when S => tx <= '0';
      when B0 => tx <= copy(0);
      when B1 => tx <= copy(1);
      when B2 => tx <= copy(2);
      when B3 => tx <= copy(3);
      when B4 => tx <= copy(4);
      when B5 => tx <= copy(5);
      when B6 => tx <= copy(6);
      when B7 => tx <= copy(7);
      when P => tx <= '1';
    end case;
  end process;
end architecture;
