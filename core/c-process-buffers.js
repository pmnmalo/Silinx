// Silinx HLS (#1707): the memory between two processes of a DATAFLOW region (core/c-processes.js), in VHDL and in Verilog: its
// writer's port while it writes, its reader's after, a word read the cycle after its address. Of two ports when a process
// accesses its array on both (#1901), each the same. Isomorphic ES module: no DOM and no Node APIs.
//
//   bufferOf(name, n, w, aw, signals) -> the buffer: { name, n, w, aw, ports: [{ k: '' | '1', addr, ce, we, d, q }] }, each a list
//     of the processes' signals ({ s, w }), as signals('_address0') gives them; one port when no process drives a second
//   vhdlBufferSignals(b) / verilogBufferSignals(b), vhdlBuffer(b, conv, stall) / verilogBuffer(b, conv, stall) -> lines

export function bufferOf(name, n, w, aw, signals) {
  const port = (k, no) => ({ k, no, addr: signals(`_address${no}`), ce: signals(`_ce${no}`), we: signals(`_we${no}`), d: signals(`_d${no}`), q: signals(`_q${no}`) });
  return { name, n, w, aw, ports: signals('_ce1').length ? [port('', 0), port('1', 1)] : [port('', 0)] };
}

/** The address of a port: its writer's when it accesses, else that of the reader that does. */
function addressed({ no, addr, ce, we }) {
  const of = (x, sfx) => x.s.slice(0, x.s.length - sfx.length);
  const wce = ce.find((x) => we.some((y) => of(y, `_we${no}`) === of(x, `_ce${no}`))) ?? null;
  const waddr = wce ? addr.find((x) => of(x, `_address${no}`) === of(wce, `_ce${no}`)) : null;
  return { wce, waddr, others: addr.filter((x) => x !== waddr), ceOf: (x) => `${of(x, `_address${no}`)}_ce${no}` };
}

export function vhdlBufferSignals(b) {
  return [`  type ${b.name}_t is array (0 to ${b.n - 1}) of std_logic_vector(${b.w - 1} downto 0);`, `  signal ${b.name} : ${b.name}_t;`,
    ...b.ports.flatMap(({ k }) => [`  signal ${b.name}_addr${k} : unsigned(${b.aw - 1} downto 0);`, `  signal ${b.name}_ce${k}, ${b.name}_we${k} : std_logic;`, `  signal ${b.name}_d${k}, ${b.name}_q${k} : std_logic_vector(${b.w - 1} downto 0);`])];
}

export function vhdlBuffer(b, conv, stall) {
  const L = [], addrOf = (x) => (x.w === 1 ? `(0 => ${x.s}, others => '0')` : `resize(unsigned(${x.s}), ${b.aw})`);
  for (const p of b.ports) {
    const { k } = p, { wce, waddr, others, ceOf } = addressed(p);
    let a = others.length ? addrOf(others.at(-1)) : `to_unsigned(0, ${b.aw})`;
    for (const x of others.slice(0, -1).reverse()) a = `${addrOf(x)} when ${ceOf(x)} = '1' else ${a}`;
    if (waddr) a = `${addrOf(waddr)} when ${wce.s} = '1' else ${a}`;
    L.push(`  ${b.name}_ce${k} <= ${p.ce.map((x) => x.s).join(' or ') || "'0'"};`, `  ${b.name}_addr${k} <= ${a};`, `  ${b.name}_we${k} <= ${p.we.map((x) => x.s).join(' or ') || "'0'"};`,
      `  ${b.name}_d${k} <= ${p.d.length ? conv(p.d[0].s, p.d[0].w, b.w) : '(others => \'0\')'};`);
    for (const q of p.q) L.push(`  ${q.s} <= ${conv(`${b.name}_q${k}`, b.w, q.w)};`);
  }
  // (both in one process: one driver of the memory)
  L.push('  process (ap_clk)', '  begin', '    if rising_edge(ap_clk) then');
  for (const { k } of b.ports) {
    const at = `${b.name}(to_integer(${b.name}_addr${k}))`;
    L.push(`      if ${b.name}_ce${k} = '1'${stall ? " and ap_ce = '1'" : ''} then`, `        if ${b.name}_we${k} = '1' then`, `          ${at} <= ${b.name}_d${k};`, '        end if;', `        ${b.name}_q${k} <= ${at};`, '      end if;');
  }
  return [...L, '    end if;', '  end process;'];
}

export function verilogBufferSignals(b) {
  return [`  reg [${b.w - 1}:0] ${b.name} [0:${b.n - 1}];`,
    ...b.ports.flatMap(({ k }) => [`  reg [${b.w - 1}:0] ${b.name}_q${k};`, `  wire [${b.aw - 1}:0] ${b.name}_addr${k};`, `  wire ${b.name}_ce${k}, ${b.name}_we${k};`, `  wire [${b.w - 1}:0] ${b.name}_d${k};`])];
}

export function verilogBuffer(b, conv, stall) {
  const L = [];
  for (const p of b.ports) {
    const { k } = p, { wce, waddr, others, ceOf } = addressed(p);
    let a = others.length ? others.at(-1).s : `${b.aw}'d0`;
    for (const x of others.slice(0, -1).reverse()) a = `${ceOf(x)} ? ${x.s} : ${a}`;
    if (waddr) a = `${wce.s} ? ${waddr.s} : ${a}`;
    L.push(`  assign ${b.name}_ce${k} = ${p.ce.map((x) => x.s).join(' | ') || "1'b0"};`, `  assign ${b.name}_addr${k} = ${a};`, `  assign ${b.name}_we${k} = ${p.we.map((x) => x.s).join(' | ') || "1'b0"};`,
      `  assign ${b.name}_d${k} = ${p.d.length ? p.d[0].s : `${b.w}'d0`};`);
    for (const q of p.q) L.push(`  assign ${q.s} = ${conv(`${b.name}_q${k}`, b.w, q.w)};`);
    L.push(`  always @(posedge ap_clk) if (${b.name}_ce${k}${stall ? ' && ap_ce' : ''}) begin`, `    if (${b.name}_we${k}) ${b.name}[${b.name}_addr${k}] <= ${b.name}_d${k};`, `    ${b.name}_q${k} <= ${b.name}[${b.name}_addr${k}];`, '  end');
  }
  return L;
}
