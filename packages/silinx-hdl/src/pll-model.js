// Silinx - what the functional models of the PLLs of unisim-mmcm.js and machxo-prims.js are made of (#10609): the VHDL of their
// lock, of an output clock and of the check of their feedback. An output is worked out from the input clock's measured
// period, exactly (M periods every K of the input's, each edge from the first of them), and starts again on the input's edge
// every K: no error adds up. No jitter, no lock time: the lock comes after 3 of the input's rising edges.
//
// Isomorphic ES module (browser + Node), no DOM.

const LOCK_CYCLES = 3;

/** The signals and functions the processes below use (an architecture's declarations). */
export const PLL_DECLS = `  signal p : time := 0 ns;               -- the input clock's period
  signal lk, lost, quiet : boolean := false;   -- locked; since then the input clock stopped or changed; no edge of it lately
  function gcd(a, b : integer) return integer is
    variable x, y, r : integer;
  begin
    x := a; y := b;
    while y /= 0 loop r := x mod y; x := y; y := r; end loop;
    return x;
  end function;
`;

/** The lock: `input` the clock's pin, `stop` the boolean signal that holds the PLL in reset. The lock is lost when the clock
 *  stops or its period changes by 1 in 50; it is back after a reset or, `relock`, once the clock runs again. */
export const pllLock = (input, stop, relock) => `
  process (${input}, ${stop}, quiet)
    variable last : time := 0 ns;
    variable n : integer := 0;
  begin
    if ${stop} then n := 0; lk <= false; lost <= false;
    elsif rising_edge(${input}) then
      quiet <= false;   -- (what was to come before the reset, off)
      if n > 0 then
        if lk and abs ((now - last) - p) > p / 50 then lost <= true; n := 0; end if;
        p <= now - last;
        quiet <= false, true after 4 * (now - last);
      end if;
      last := now;
      if n < ${LOCK_CYCLES} then n := n + 1; end if;
      if n >= ${LOCK_CYCLES} then lk <= true;${relock ? ' lost <= false;' : ''} end if;
    elsif quiet and quiet'event and lk then lost <= true; n := 0;
    end if;
  end process;`;

/** An output clock, the signal `sig`: `m` periods every `k` of the input's (integer expressions, reduced here), each high for
 *  `duty` thousandths of it, after `shift` / `per` of its period (0 to 1). */
export const pllClock = (sig, input, stop, { m, k, duty = '500', shift = '0', per = '1' }) => `
  process (${input}, ${stop})
    constant G : integer := gcd(${m}, ${k});
    constant M : integer := (${m}) / G;
    constant K : integer := (${k}) / G;
    variable c : integer := 0;
    variable all_t, t, t0 : time;
  begin
    if ${stop} then c := 0; ${sig} <= transport '0';
    elsif rising_edge(${input}) and lk then
      if c = 0 then
        all_t := p * K;
        t := all_t / M;
        for i in 0 to M - 1 loop
          t0 := (all_t * i) / M + (t * (${shift})) / (${per});
          ${sig} <= transport '1' after t0;
          ${sig} <= transport '0' after t0 + (t * (${duty})) / 1000;
        end loop;
      end if;
      c := c + 1;
      if c >= K then c := 0; end if;
    end if;
  end process;`;

/** The feedback's check, said once: the pin `fb` (`pin` its name to the user) must have a clock
 *  of `k` / `m` of the input's period, as the frequencies above take it. */
export const pllFeedback = (name, fb, input, { m, k, from, pin = fb }) => `
  process (${input}, ${fb})
    variable last, per : time := 0 ns;
    variable n : integer := 0;
    variable seen, said : boolean := false;
  begin
    if rising_edge(${fb}) then
      if seen then per := now - last; end if;
      last := now; seen := true;
    end if;
    if rising_edge(${input}) and lk and not lost and not said then
      n := n + 1;
      if n = 4 * (${k}) + 8 then
        said := true;
        if per = 0 ns then report "${name}: its ${pin} has no clock: it must have ${from}, or the device's does not lock" severity warning;
        elsif abs (per - (p * (${k})) / (${m})) > per / 50 then report "${name}: its ${pin} is not ${from}: the frequencies here are those with that feedback" severity warning;
        end if;
      end if;
    end if;
  end process;`;

/** A process that says, at the start, what of the generics is not modelled or not allowed: [VHDL condition, text]. */
export const pllChecks = (name, checks) => `
  process
  begin
${checks.map(([when, text]) => `    if ${when} then report "${name}: ${text}" severity warning; end if;`).join('\n')}
    wait;
  end process;`;
