library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

-- a serial transmitter: a state for each part of the frame
entity uart_tx is
  generic (DIV : integer := 434);
  port (clk, rst, start : in std_logic; data : in std_logic_vector(7 downto 0); tx, busy : out std_logic);
end entity;

architecture rtl of uart_tx is
  type state_t is (IDLE, START_BIT, DATA_BITS, STOP_BIT);
  signal state, next_state : state_t;
  signal baud : unsigned(15 downto 0);
  signal idx : unsigned(2 downto 0);
  signal reg : std_logic_vector(7 downto 0);
  signal tick : std_logic;
begin
  tick <= '1' when baud = DIV - 1 else '0';

  process (clk)
  begin
    if rising_edge(clk) then
      if rst = '1' then
        state <= IDLE;
        baud <= (others => '0');
        idx <= (others => '0');
      else
        state <= next_state;
        if state = IDLE or tick = '1' then
          baud <= (others => '0');
        else
          baud <= baud + 1;
        end if;
        if state = IDLE and start = '1' then
          reg <= data;
          idx <= (others => '0');
        elsif state = DATA_BITS and tick = '1' then
          idx <= idx + 1;
        end if;
      end if;
    end if;
  end process;

  process (state, start, tick, idx)
  begin
    next_state <= state;
    case state is
      when IDLE => if start = '1' then next_state <= START_BIT; end if;
      when START_BIT => if tick = '1' then next_state <= DATA_BITS; end if;
      when DATA_BITS => if tick = '1' and idx = 7 then next_state <= STOP_BIT; end if;
      when STOP_BIT => if tick = '1' then next_state <= IDLE; end if;
    end case;
  end process;

  with state select tx <=
    '0' when START_BIT,
    reg(to_integer(idx)) when DATA_BITS,
    '1' when others;
  busy <= '0' when state = IDLE else '1';
end architecture;
