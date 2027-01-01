// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// vga-fpga on a board whose clock is slower than a pixel's, 25 MHz (#10609): its pixels' clock made by the FPGA's own PLL,
// MMCM or DCM. The project gets one more source, vga_clock.vhd, beside vga.vhd (each family's own: its clock manager is another
// primitive), and vga.vhd clocks its pixels with it where CLK_HZ, the board's clock, is under 25 MHz: the example's test
// bench, which gives 50 MHz, simulates the same design with the clock past it. Until that clock is locked the design is in
// reset: vga_sync.vhd's counters at the picture's start, the monitor's pulses at rest and its colour black. On another board
// the project is the example's, byte for byte. Only the example's own vga.vhd and vga_sync.vhd are changed: with one whose
// lines the user changed there, both are left as they are.
// The pixels' clock: 640x480 at 60 Hz has 25.175 MHz, 0.5 % more or less (the pixel clock's tolerance in VESA's safe mode
// timing document, SMT640): 25.049 to 25.301 MHz.
// The Papilio One's 32 MHz (#11055) is faster, and vga.vhd, which divides the board's clock by a whole number, would take it whole: 27 %
// too fast. Its clock is made too, its vga.vhd asking for it under 37.5 MHz, up to where the example divides by one.
// So it is on the Tang boards of a 27 MHz clock (#11068: 7 % too fast) and on the OrangeCrab, whose 48 MHz halved is 5 % too slow: asked for under
// 50 MHz there, the made clock then a pixel a cycle. The boards of a 25, 50 or 100 MHz clock keep it: their 25.000 MHz is what teaching designs use for
// this picture, and monitors take it. The Tang Nano 4K keeps its 27 MHz: its PLL, the PLLVR, is not in Silinx's gowin_pack.
// Used where gates-fpga's inverters are (core/example-levels.js). Isomorphic module.

const TITLE = '-- Silinx example: a picture on a VGA monitor (640x480 at 60 Hz)';

// vga.vhd's and vga_sync.vhd's lines, the example's and the ones with the pixels' clock made
// (`limit`: the board's clocks it is made under, as vga.vhd says them)
const SLOWER = { hz: '25_000_000', when: "that is slower than a pixel's 25 MHz" }, NEAR = { hz: '37_500_000', when: "a pixel's 25 MHz is no whole part of it" };
// (the board's clock halved without it: the made one is a pixel a cycle, its clock divided by one)
const HALF = { hz: '50_000_000', when: "half of it is no pixel's 25 MHz", edits: [['        if hz < 37_500_000 then return 1; else', '        if hz < 50_000_000 then return 1; else']] };
const LIMITS = [SLOWER, NEAR, HALF];
const editsOf = (limit) => ({ 'vga.vhd': [
  ...(limit.edits || []),
  ["    signal swOn  : STD_LOGIC_VECTOR (0 downto 0);\nbegin\n", `    signal swOn  : STD_LOGIC_VECTOR (0 downto 0);
    -- the pixels' clock: the board's own, or, when ${limit.when}, made from it (vga_clock.vhd)
    signal pclk  : STD_LOGIC;
    signal rst   : STD_LOGIC;                      -- '1' until the made clock is locked
begin
    made: if CLK_HZ < ${limit.hz} generate
        clock: entity work.vga_clock port map (clk => clk, pclk => pclk, rst => rst);
    end generate;
    own: if CLK_HZ >= ${limit.hz} generate
        pclk <= clk;
        rst  <= '0';
    end generate;

`],
  ['port map (clk => clk, pixel => pixel,', 'port map (clk => pclk, rst => rst, pixel => pixel,'],
  ["    -- the square: moved once a frame, after the picture, while a button is held\n    process (clk)\n", "    -- the square: moved once a frame, after the picture, while a button is held\n    process (pclk)\n"],
  ["        if rising_edge(clk) then\n            sync1 <= btnOn;", "        if rising_edge(pclk) then\n            sync1 <= btnOn;"],
  ["registered together (one pixel later)\n    process (clk)\n", "registered together (one pixel later)\n    process (pclk)\n"],
  ["        if rising_edge(clk) then\n            if pixel = '1' then\n                hs <= hsync;",
    "        if rising_edge(pclk) then\n            if rst = '1' then\n                hs <= '1';\n                vs <= '1';\n                rgb <= \"00000000\";\n            elsif pixel = '1' then\n                hs <= hsync;"],
], 'vga_sync.vhd': [
  ["    Port ( clk    : in  STD_LOGIC;\n", "    Port ( clk    : in  STD_LOGIC;\n           rst    : in  STD_LOGIC;                 -- '1': the counters at the picture's start\n"],
  ["            if half = '1' then\n                if hc = H_TOTAL - 1 then\n",
    "            if rst = '1' then\n                pace <= 0;\n                half <= '0';\n                hc <= 0;\n                vc <= 0;\n                hvis <= '1';\n                vvis <= '1';\n                vis  <= '1';\n            elsif half = '1' then\n                if hc = H_TOTAL - 1 then\n"],
] });

// vga_sync.vhd's pixel enable, [the example's lines, those with the clock made] (#12183): the example's has no flip-flop for a pixel every
// cycle; with the clock made it has the one its reset holds at '0', as every board's had before
const HALF_ZERO = "    signal half : STD_LOGIC := '0';\n";
const ENABLE = [
  [`${HALF_ZERO}    signal hc `, `${HALF_ZERO}    signal pace : integer range 0 to DIV - 1 := 0;\n    signal hc `],
  [`        variable h, v : STD_LOGIC;
    begin
        if rising_edge(clk) then
`, `        variable h, v : STD_LOGIC;
    begin
        if rising_edge(clk) then
            -- the pixel enable: one cycle in DIV (the cycle after pace's DIV - 2)
            if pace = DIV - 1 then pace <= 0; else pace <= pace + 1; end if;
            if DIV = 1 or pace = DIV - 2 then half <= '1'; else half <= '0'; end if;
`],
  [`    -- the pixel enable: every cycle, or one in DIV (the cycle after pace's DIV - 2)
    each: if DIV = 1 generate
        half <= '1';
    end generate;
    some: if DIV > 1 generate
        process (clk)
            variable pace : integer range 0 to DIV - 1 := 0;
        begin
            if rising_edge(clk) then
                if pace = DIV - 2 then half <= '1'; else half <= '0'; end if;
                if pace = DIV - 1 then pace := 0; else pace := pace + 1; end if;
            end if;
        end process;
    end generate;

    pixel  <= half;
`, '    pixel  <= half;\n'],
];
// all of them, or the text as it is (k 0, to the clock made: null when it is neither the example's nor an earlier project's)
const swapEnable = (text, k) => {
  const all = (x) => ENABLE.every((e) => text.includes(e[x]));
  if (k ? all(1) : all(0) && !all(1)) return ENABLE.reduce((t, e) => t.replace(e[k], () => e[1 - k]), text);
  return k || all(1) ? text : null;
};

// (rst: '1' until LOCKED, then two edges of the made clock more; back to '1' at once when the lock is lost)
const source = ({ what, how, library, decls = '', body, why = ['the board\'s clock is', 'slower than the 25.175 MHz of a pixel of 640x480 at 60 Hz.'] }) => `----------------------------------------------------------------------------------
-- Silinx example (vga): the pixels' clock, made by the ${what}: ${why[0]}
-- ${why[1]}
${how.map((l) => `--   ${l}`).join('\n')}
----------------------------------------------------------------------------------
library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
${library}

entity vga_clock is
    Port ( clk  : in  STD_LOGIC;                   -- the board's clock
           pclk : out STD_LOGIC;                   -- the pixels' clock
           rst  : out STD_LOGIC );                 -- '1' until it is locked, and two of its edges more
end vga_clock;

architecture Behavioral of vga_clock is
${decls}    signal fast, locked : STD_LOGIC;
    signal ready : STD_LOGIC_VECTOR (1 downto 0) := "00";
begin
${body}
    process (fast, locked)
    begin
        if locked = '0' then
            ready <= "00";
        elsif rising_edge(fast) then
            ready <= ready(0) & '1';
        end if;
    end process;
    rst  <= not ready(1);
    pclk <= fast;
end Behavioral;
`;

// the iCE40's PLL: its clock from the pad beside it (SB_PLL40_PAD) or from any other (SB_PLL40_CORE)
const ice40 = (cell, pin) => ({ mhz: 25.125, text: source({
  what: "iCE40's PLL",
  how: ['12 MHz x (DIVF + 1) / 2 ** DIVQ = 12 x 67 / 32 = 25.125 MHz: a line of 800 pixels every 31.84 us (31.41 kHz)'],
  library: 'library sb_ice40_components_syn;\nuse sb_ice40_components_syn.components.all;',
  body: `    pll: ${cell}
        generic map ( FEEDBACK_PATH => "SIMPLE", DIVR => "0000", DIVF => "1000010", DIVQ => "101", FILTER_RANGE => "001" )
        port map ( ${pin} => clk, PLLOUTGLOBAL => fast, LOCK => locked, RESETB => '1', BYPASS => '0' );
` }) });

// the Gowin's rPLL (#11068): its CLKOUTD, as 27 x 14 / 15 alone would have a reference under the PLL's 2.4 or 2.6 MHz
const rpll = (chip, library) => ({ mhz: 25.2, limit: NEAR, text: source({
  what: `${chip}'s PLL`, why: ["the board's clock,", '27 MHz, is no whole multiple of the 25.175 MHz of a pixel of 640x480 at 60 Hz.'],
  how: ['27 MHz x (FBDIV_SEL + 1) / (IDIV_SEL + 1) = 27 x 28 / 5 = 151.2 MHz, divided by DYN_SDIV_SEL: 151.2 / 6 = 25.2 MHz,', 'a line of 800 pixels every 31.75 us (31.5 kHz)'],
  library: `library ${library};\nuse ${library}.components.all;`,
  body: `    pll: rPLL
        generic map ( FCLKIN => "27", IDIV_SEL => 4, FBDIV_SEL => 27, ODIV_SEL => 4, DYN_SDIV_SEL => 6, DEVICE => "${chip}" )
        port map ( CLKIN => clk, CLKFB => '0', RESET => '0', RESET_P => '0', CLKOUTD => fast, LOCK => locked );
` }) });

// the 7-series' MMCM (CLKIN1_PERIOD: the board's clock's)
const mmcm = (period) => ({ mhz: 25.2, text: source({
  what: "7-series' MMCM",
  how: ['12 MHz x CLKFBOUT_MULT_F / CLKOUT0_DIVIDE_F = 12 x 63 / 30 = 25.2 MHz: a line of 800 pixels every 31.75 us (31.5 kHz)'],
  library: 'library UNISIM;\nuse UNISIM.VComponents.all;',
  decls: '    signal feedback, made : STD_LOGIC;\n',
  body: `    mmcm: MMCME2_BASE
        generic map ( CLKIN1_PERIOD => ${period}, CLKFBOUT_MULT_F => 63.0, CLKOUT0_DIVIDE_F => 30.0 )
        port map ( CLKIN1 => clk, CLKFBIN => feedback, CLKFBOUT => feedback, RST => '0', PWRDWN => '0', CLKOUT0 => made, LOCKED => locked );
    net: BUFG port map ( I => made, O => fast );
` }) });

// the Spartan-3A's, the Spartan-3E's and the Spartan-6's DCM: CLKFX, the board's clock x m / d
const dcm = (what, { from, m, d, period, mhz, line, why }) => ({ mhz, text: source({
  what, ...(why ? { why } : {}),
  how: [`${from} MHz x CLKFX_MULTIPLY / CLKFX_DIVIDE = ${from} x ${m} / ${d} = ${mhz} MHz: a line of 800 pixels every ${line}`],
  library: 'library UNISIM;\nuse UNISIM.VComponents.all;',
  decls: '    signal clk_in, fx : STD_LOGIC;\n',
  body: `    pin: IBUFG port map ( I => clk, O => clk_in );
    dcm: DCM_SP
        generic map ( CLKFX_MULTIPLY => ${m}, CLKFX_DIVIDE => ${d}, CLKIN_PERIOD => ${period}, CLK_FEEDBACK => "NONE" )
        port map ( CLKIN => clk_in, CLKFB => '0', RST => '0', DSSEN => '0', PSCLK => '0', PSEN => '0', PSINCDEC => '0', CLKFX => fx, LOCKED => locked );
    net: BUFG port map ( I => fx, O => fast );
` }) });

// the Papilio One's, bare and with its VGA connector (#11055, #10936)
const PAPILIO = { limit: NEAR, ...dcm("Spartan-3E's DCM", { from: 32, m: 11, d: 14, period: '31.25', mhz: 25.143, line: '31.82 us (31.43 kHz)',
  why: ["the board's clock,", "32 MHz, is no whole multiple of the 25.175 MHz of a pixel of 640x480 at 60 Hz."] }) };
/** The boards whose vga-fpga makes its pixels' clock: { mhz: its frequency, text: vga_clock.vhd, limit: vga.vhd's (SLOWER) }. */
export const VGA_CLOCKS = {
  'icebreaker-vga': ice40('SB_PLL40_PAD', 'PACKAGEPIN'),
  'icestick-vga': ice40('SB_PLL40_CORE', 'REFERENCECLK'),
  'upduino-vga': ice40('SB_PLL40_CORE', 'REFERENCECLK'),
  'gatemate-evb-vga': { mhz: 25.2, text: source({
    what: "GateMate's PLL",
    how: ['10 MHz to 25.2 MHz: a line of 800 pixels every 31.75 us (31.5 kHz)'],
    library: 'library cc_lib;\nuse cc_lib.components.all;',
    body: `    pll: CC_PLL
        generic map ( REF_CLK => "10.0", OUT_CLK => "25.2", PERF_MD => "SPEED", CI_FILTER_CONST => 2, CP_FILTER_CONST => 4 )
        port map ( CLK_REF => clk, CLK_FEEDBACK => '0', USR_CLK_REF => '0', USR_LOCKED_STDY_RST => '0', USR_PLL_LOCKED => locked, CLK0 => fast );
` }) },
  'cmod-a7': mmcm('83.33'),
  'arty-s7': mmcm('83.333'),
  'machxo3-sk-vga': { mhz: 25.2, text: source({
    what: "MachXO3's PLL",
    how: ['the VCO at 12 MHz x CLKFB_DIV x CLKOP_DIV = 12 x 3 x 14 = 504 MHz, divided by CLKOS_DIV: 504 / 20 = 25.2 MHz,', 'a line of 800 pixels every 31.75 us (31.5 kHz)'],
    library: 'library machxo3l;\nuse machxo3l.components.all;',
    decls: '    signal feedback : STD_LOGIC;\n',
    body: `    pll: EHXPLLJ
        generic map ( CLKI_DIV => 1, CLKFB_DIV => 3, CLKOP_DIV => 14, CLKOP_CPHASE => 13, CLKOS_DIV => 20, CLKOS_CPHASE => 19 )
        port map ( CLKI => clk, CLKFB => feedback, CLKOP => feedback, CLKOS => fast, RST => '0', STDBY => '0', LOCK => locked );
` }) },
  'orangecrab-vga': { mhz: 25.2, limit: HALF, text: source({
    what: "ECP5's PLL", why: ["half of the board's clock,", '48 MHz, is 24 MHz: too slow for the 25.175 MHz of a pixel of 640x480 at 60 Hz.'],
    how: ['the VCO at 48 MHz x CLKFB_DIV x CLKOP_DIV / CLKI_DIV = 48 x 3 x 14 / 4 = 504 MHz, divided by CLKOS_DIV: 504 / 20 = 25.2 MHz,', 'a line of 800 pixels every 31.75 us (31.5 kHz)'],
    library: 'library ecp5u;\nuse ecp5u.components.all;',
    decls: '    signal feedback : STD_LOGIC;\n',
    body: `    pll: EHXPLLL
        generic map ( CLKI_DIV => 4, CLKFB_DIV => 3, CLKOP_DIV => 14, CLKOP_CPHASE => 13, CLKOS_ENABLE => "ENABLED", CLKOS_DIV => 20, CLKOS_CPHASE => 19 )
        port map ( CLKI => clk, CLKFB => feedback, CLKOP => feedback, CLKOS => fast, RST => '0', STDBY => '0', LOCK => locked );
` }) },
  'tangnano9k-vga': rpll('GW1NR-9C', 'gw1nr'),
  'tangnano20k-vga': rpll('GW2AR-18C', 'gw2ar'),
  'tangprimer20k-vga': rpll('GW2A-18C', 'gw2a'),
  'tangnano1k-vga': rpll('GW1NZ-1', 'gw1nz'),
  'elbert-v2': dcm("Spartan-3A's DCM", { from: 12, m: 21, d: 10, period: '83.333', mhz: 25.2, line: '31.75 us (31.5 kHz)' }),
  // (the Cmod S6's, with a VGA connector on its DIP pins, #10748)
  'cmod-s6': dcm("Spartan-6's DCM", { from: 8, m: 22, d: 7, period: '125.0', mhz: 25.143, line: '31.82 us (31.43 kHz)' }),
  'papilio-one': PAPILIO,
  'papilio-one-vga': PAPILIO,
};

const swap = (name, text, k, limit) => {   // k 0: the example's lines to the made clock's; 1: back. null: a line is not there
  let out = text;
  for (const e of editsOf(limit)[name]) {
    if (out.split(e[k]).length !== 2) return null;
    out = out.replace(e[k], () => e[1 - k]);
  }
  return name === 'vga_sync.vhd' ? swapEnable(out, k) : out;
};
// the example's lines from those of a made clock, whatever its limit; null: they are not a made clock's
const exampleLines = (name, text) => LIMITS.map((l) => swap(name, text, 1, l)).find((x) => x !== null) ?? null;

/** A project made from vga-fpga for a board (resolveBoard's result, or the board itself): `texts` { path: text } its files, `project` its
 *  silinx.json. { files: { path: text } what to write, list: its silinx.json's new `files`, drop: its source of the pixels'
 *  clock that it has no more (or null), path: vga.vhd's, clock: the source's path, mhz (null: the board's own clock) }, or
 *  null: nothing to change. */
export function clockForBoard(project, texts, resolved) {
  const path = Object.keys(texts).find((f) => /(^|\/)vga\.vhd$/i.test(f) && String(texts[f]).includes(TITLE));
  if (!path || !resolved) return null;
  const made = VGA_CLOCKS[(resolved.board ?? resolved).id], clock = path.replace(/vga\.vhd$/i, 'vga_clock.vhd'), list = project.files || [];
  const has = list.some((f) => f.path === clock) || clock in texts, files = {};
  let done = true;   // (changed there already: made again only for another family's clock)
  for (const [f, name] of [[path, 'vga.vhd'], [path.replace(/vga\.vhd$/i, 'vga_sync.vhd'), 'vga_sync.vhd']]) {
    if (texts[f] == null) return null;
    const text = texts[f].replace(/\r\n/g, '\n'), was = exampleLines(name, text), changed = made ? swap(name, was ?? text, 0, made.limit ?? SLOWER) : was;
    if (changed === null || (made && was !== null && !has)) return null;   // (the user's own lines: left)
    if (changed !== text) { files[f] = eolOf(texts[f])(changed); done = false; }
  }
  if (!made) return result({ files, path, clock, mhz: null, drop: has ? clock : null }, list);
  const text = eolOf(texts[path])(made.text);
  if (done && texts[clock] === text) return null;
  return result({ files: { ...files, [clock]: text }, path, clock, mhz: made.mhz, faster: !!made.limit, drop: null }, list);
}
const eolOf = (text) => (t) => (text.includes('\r\n') ? t.replace(/\n/g, '\r\n') : t);
const result = (r, list) => ({ ...r, list: listWith(list, r) });

// a project's sources with the clock's (before vga.vhd, which has it as an instance) or without it
function listWith(list, r) {
  const others = list.filter((f) => f.path !== r.clock);
  return r.mhz ? others.flatMap((f) => (f.path === r.path ? [{ path: r.clock, lang: 'vhdl', role: 'design' }, f] : [f])) : others;
}

/** The console's line of it. */
export const clockForBoardLine = (r, boardName) => (r.mhz
  ? `${r.path}: its pixels' clock, ${r.mhz} MHz, made from the ${boardName}'s, ${r.faster ? 'no whole multiple of' : 'slower than'} a pixel's 25 MHz, by ${r.clock}.`
  : `${r.path}: its pixels' clock from the ${boardName}'s own again${r.drop ? `; ${r.drop} taken away` : ''}.`);

/** The same in a project's files, its device's board changed to `board` (resolveBoard's result): the project `name` of the
 *  store `P` (readProject, fileTree, readFile, writeFile, deleteFile, updateProject), a multi-device project's device's in its
 *  `folder`. The console's lines of it, none when nothing changes. */
export async function clockOfProject(P, name, board, folder = null) {
  const texts = {};
  for (const f of (await P.fileTree(name)).filter((x) => /(^|\/)vga(_clock|_sync)?\.vhd$/i.test(x) && (!folder || x.startsWith(`${folder}/`)))) texts[f] = await P.readFile(name, f);
  const r = clockForBoard(await P.readProject(name), texts, board);
  if (!r) return [];
  for (const [f, text] of Object.entries(r.files)) await P.writeFile(name, f, text);
  await P.updateProject(name, (p) => ({ ...p, files: listWith(p.files || [], r) }));
  if (r.drop) await P.deleteFile(name, r.drop, { trash: true });
  return [clockForBoardLine(r, (board.board ?? board).name)];
}
