----------------------------------------------------------------------------------
-- Test bench for reaction: the reaction timer, with a fast hundredth of a second (TICK = 8 clock cycles) and a fast
-- display (REFRESH = 1: one digit per clock cycle).
--   1. after the reset: 00, the lamp off
--   2. a press, blank digits until the lamp, 100 to 355 ticks later; a press 23 ticks after it: 23, kept
--   3. a press before the lamp: two dashes, the lamp never lit
--   4. a button that bounces counts once
--   5. no press after the lamp: it stops at 99
--   6. the reset in the middle of a wait: 00, the lamp off
-- Each wrong value is reported as an ERROR; when all of them pass: "Simulation finished OK".
----------------------------------------------------------------------------------
LIBRARY ieee;
USE ieee.std_logic_1164.ALL;

ENTITY tb_reaction IS
END tb_reaction;

ARCHITECTURE behavior OF tb_reaction IS
   constant T          : integer := 8;               -- clock cycles per hundredth of a second (TICK)
   constant clk_period : time := 20 ns;
   signal clk   : std_logic := '0';
   signal rst   : std_logic := '1';
   signal btn   : std_logic := '0';
   signal seg   : std_logic_vector(6 downto 0);
   signal lamp  : std_logic;
   signal digit : std_logic;
   signal done_sim : boolean := false;
   constant DASH  : integer := 14;
   constant BLANK : integer := 15;
BEGIN
   uut: entity work.reaction
      generic map ( TICK => T, REFRESH => 1 )
      port map ( clk => clk, rst => rst, btn => btn, seg => seg, lamp => lamp, digit => digit );

   clk_process : process
   begin
      clk <= '0'; wait for clk_period/2;
      clk <= '1'; wait for clk_period/2;
      if done_sim then wait; end if;
   end process;

   stim_proc: process
      variable errors : integer := 0;
      variable waited : integer;
      procedure fail_with(msg : string) is
      begin
         if errors < 20 then report "ERROR: " & msg severity error; end if;
         errors := errors + 1;
      end procedure;
      procedure cycles(n : integer) is
      begin
         for i in 1 to n loop wait until falling_edge(clk); end loop;
      end procedure;
      -- the value the segments show: 0 to 9, a dash, blank, or -1
      function value(s : std_logic_vector(6 downto 0)) return integer is
      begin
         case s is
            when "0111111" => return 0;
            when "0000110" => return 1;
            when "1011011" => return 2;
            when "1001111" => return 3;
            when "1100110" => return 4;
            when "1101101" => return 5;
            when "1111101" => return 6;
            when "0000111" => return 7;
            when "1111111" => return 8;
            when "1101111" => return 9;
            when "1000000" => return DASH;
            when "0000000" => return BLANK;
            when others    => return -1;
         end case;
      end function;
      -- both digits and the lamp (one digit each clock cycle: REFRESH = 1)
      procedure check(tens, ones : integer; l : std_logic; what : string) is
         variable got : integer;
         variable seen : std_logic_vector(1 downto 0) := "00";
      begin
         for i in 1 to 2 loop
            wait until falling_edge(clk);
            got := value(seg);
            if digit = '1' then
               seen(1) := '1';
               if got /= tens then fail_with(what & ": the tens show " & integer'image(got) & ", expected " & integer'image(tens)); end if;
            elsif digit = '0' then
               seen(0) := '1';
               if got /= ones then fail_with(what & ": the units show " & integer'image(got) & ", expected " & integer'image(ones)); end if;
            end if;
         end loop;
         if seen /= "11" then fail_with(what & ": one of the digits is never lit"); end if;
         if lamp /= l then fail_with(what & ": the lamp is wrong"); end if;
      end procedure;
      -- the button down for three ticks, then up for the five it takes to be ready again
      procedure push is
      begin
         btn <= '1'; cycles(3 * T);
         btn <= '0'; cycles(5 * T);
      end procedure;
      -- until the lamp is lit, 400 ticks at most: the ticks waited
      procedure wait_lamp(n : out integer) is
         variable c : integer := 0;
      begin
         while lamp /= '1' and c < 400 * T loop cycles(1); c := c + 1; end loop;
         n := c / T;
      end procedure;
   begin
      -- 1. the reset
      cycles(5);
      rst <= '0'; cycles(3);                        -- (a chip's wrapper may end it a few clock edges later)
      check(0, 0, '0', "after the reset");
      cycles(5 * T);

      -- 2. a good game: the time from the lamp to the press
      push;
      check(BLANK, BLANK, '0', "waiting");
      wait_lamp(waited);
      if waited + 8 < 99 or waited + 8 > 356 then fail_with("the lamp lit after " & integer'image(waited + 8) & " ticks, not 100 to 355"); end if;
      cycles(23 * T);
      push;
      check(2, 3, '0', "a press 23 ticks after the lamp");
      cycles(50 * T);
      check(2, 3, '0', "the time is kept");

      -- 3. too early
      push;
      check(BLANK, BLANK, '0', "waiting again");
      cycles(20 * T);
      push;
      check(DASH, DASH, '0', "a press before the lamp");
      wait_lamp(waited);
      if waited < 400 then fail_with("the lamp lit after a press that was too early"); end if;

      -- 4. a button that bounces: one press, so it waits, and is not too early
      for i in 1 to 4 loop
         btn <= '1'; cycles(5);
         btn <= '0'; cycles(5);
      end loop;
      cycles(5 * T);
      check(BLANK, BLANK, '0', "a button that bounces");

      -- 5. no press: 99 at most
      wait_lamp(waited);
      if waited >= 400 then fail_with("the lamp never lit"); end if;
      cycles(98 * T);
      check(9, 8, '1', "98 ticks after the lamp");
      cycles(10 * T);
      check(9, 9, '0', "no press at all");

      -- 6. the reset while it waits
      push;
      check(BLANK, BLANK, '0', "waiting a last time");
      rst <= '1'; cycles(2); rst <= '0'; cycles(3);
      check(0, 0, '0', "the reset in the middle of a wait");

      if errors = 0 then
         report "Simulation finished OK" severity note;
      else
         report "Simulation finished with " & integer'image(errors) & " error(s)" severity error;
      end if;
      done_sim <= true;
      wait;
   end process;
END;
