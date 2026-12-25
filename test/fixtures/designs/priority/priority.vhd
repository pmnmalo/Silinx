-- A priority encoder of eight requests, the leading zeros of a word, and the last request served.
library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

entity priority is
  port (
    clk   : in  std_logic;
    req   : in  std_logic_vector(7 downto 0);
    grant : out std_logic_vector(3 downto 0);   -- the highest request, from 1; 0: none
    zeros : out std_logic_vector(3 downto 0);
    last  : out std_logic_vector(2 downto 0)
  );
end priority;

architecture rtl of priority is
  function highest(v : std_logic_vector(7 downto 0)) return integer is
  begin
    for i in 7 downto 0 loop
      if v(i) = '1' then
        return i + 1;
      end if;
    end loop;
    return 0;
  end highest;

  signal served : unsigned(2 downto 0) := (others => '0');
begin
  grant <= std_logic_vector(to_unsigned(highest(req), 4));

  process (req)
    variable n : integer range 0 to 8;
  begin
    n := 0;
    for i in 7 downto 0 loop
      exit when req(i) = '1';
      n := n + 1;
    end loop;
    zeros <= std_logic_vector(to_unsigned(n, 4));
  end process;

  process (clk)
    procedure serve is
    begin
      for i in 0 to 7 loop
        if req(i) = '1' then
          served <= to_unsigned(i, 3);
          return;
        end if;
      end loop;
    end serve;
  begin
    if rising_edge(clk) then
      serve;
    end if;
  end process;
  last <= std_logic_vector(served);
end rtl;
