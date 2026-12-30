// The project's messages in Portuguese (web/js/i18n-project.js): Move to Library's, translated; and every pattern of t()'s,
// the dictionaries loaded after start-up too, in linear time on such a line (CodeQL js/redos, #8338, #8339, #9482, #10312,
// #10368, #10490).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
const { notRemovedLine } = await import('../web/js/history.js');
const { githubNotMoved } = await import('../core/project-rename.js');

test('Move to Library: a module, several, a device listing them, what was made, translated (core/library-moves.js)', () => {
  const cases = [
    ['Move to Library: dec (basys2/dec.sch → lib/dec.sch, basys2/dec.vhd → lib/dec.vhd); add (basys2/add.vhd → lib/add.vhd); basys2 lists them in its Modules.',
      'Mover para a Biblioteca: dec (basys2/dec.sch → lib/dec.sch, basys2/dec.vhd → lib/dec.vhd); add (basys2/add.vhd → lib/add.vhd); basys2 lista-os nos seus Módulos.'],
    ['Move to Library: dec (basys2/dec.sch → lib/dec.sch); add (basys2/add.vhd → lib/add.vhd); basys2 lists them in its Modules; dec.vhd generated from dec.sch.',
      'Mover para a Biblioteca: dec (basys2/dec.sch → lib/dec.sch); add (basys2/add.vhd → lib/add.vhd); basys2 lista-os nos seus Módulos; dec.vhd gerado a partir de dec.sch.'],
    ['Move to Library: dec (basys2/dec.sch → lib/dec.sch); basys2 lists it in its Modules.',
      'Mover para a Biblioteca: dec (basys2/dec.sch → lib/dec.sch); basys2 lista-o nos seus Módulos.'],
    ['Move to Library: dec (bench/dec.sch → lib/dec.sch); dec.vhd generated from dec.sch; uno lists it in its Modules.',
      'Mover para a Biblioteca: dec (bench/dec.sch → lib/dec.sch); dec.vhd gerado a partir de dec.sch; uno lista-o nos seus Módulos.'],
    ['Move to Library: dec (bench/dec.sch → lib/dec.sch).', 'Mover para a Biblioteca: dec (bench/dec.sch → lib/dec.sch).'],
  ];
  for (const [en, pt] of cases) assert.equal(t(en), pt);
});

test('#10854 #10855 what an Undo or Rename Project left undone, translated (without the tag, as the console draws it)', () => {
  const cases = [
    [notRemovedLine('New Source', 'src/new.vhd', 'resource busy or locked'), 'Nova Fonte: src/new.vhd não pôde ser removido (resource busy or locked): fica na pasta do projeto.'],
    [githubNotMoved('one', 'two', 'no space left'), "a ligação de 'one' ao seu repositório do GitHub não foi movida para 'two' (no space left): 'two' não é um clone dele, e um projeto novo com o nome 'one' seria."],
  ];
  for (const [en, pt] of cases) assert.equal(t(en.replace(/^WARNING: /, '')), pt);
});

// `f` run, stopped after a minute (a pattern that backtracks exponentially fails the test, never hangs it): its time (ms)
function timeOf(f) {
  const t0 = performance.now();
  vm.runInNewContext('f()', { f }, { timeout: 60000 });
  return performance.now() - t0;
}

// #8338, #8339: '(.+?)' in each module's brackets and '(?:; .+)+' in the tail matched '); 0 (' or '; ' two ways, and a line of
// many of them backtracked exponentially (CodeQL alerts #269, #270). #9482: one '; .+' tail tried at each '); ' was still
// quadratic. Such a line, which no pattern takes, 16 times as long: 16 times the time when linear, 256 when quadratic; the
// limit between them, 64, is 4 times from both (4 times as long, with 8 the limit, failed on a slow machine, #10312). The
// least of up to five runs of each, in turn, until they are within it.
test('#8338 #8339 #9482 #10312 the patterns in linear time on a line of many "); 0 (", "; " or "); b lists it in its Modules; 0 (" (CodeQL js/redos)', () => {
  const lines = {
    '); 0 (': (n) => `Move to Library: 0 (a); 0 (${'a); 0 ('.repeat(n)}`,
    '; ': (n) => `Move to Library: 0 ('); ${'a; '.repeat(n)}`,
    'lists it': (n) => `Move to Library: 0 (a${'); b lists it in its Modules; 0 (a'.repeat(n)}`,
  };
  for (const [name, line] of Object.entries(lines)) {
    const short = line(2500), long = line(40000);
    const ms = { short: Infinity, long: Infinity };
    t(short);   // (the patterns compiled first: a first run's time is mostly that)
    for (let i = 0; i < 5 && !(ms.long < 64 * ms.short); i++) {
      ms.short = Math.min(ms.short, timeOf(() => assert.equal(t(short), short, 'no translation')));
      ms.long = Math.min(ms.long, timeOf(() => assert.equal(t(long), long, 'no translation')));
    }
    assert.ok(ms.long < 64 * ms.short, `${name}: ${ms.short.toFixed(1)} ms, 16 times as long ${ms.long.toFixed(1)} ms`);
  }
});

test('#10312 KiCad\'s libraries fetched, or kept from before (web/js/circuit-kicad-browse.js): translated; another end, not', () => {
  assert.equal(t('Example logic parts 1.2.0 (CC-BY-4.0): kept from before, 1 symbol library, 1 footprint(s)'),
    'Example logic parts 1.2.0 (CC-BY-4.0): guardada de antes, 1 biblioteca(s) de símbolos, 1 footprint(s)');
  assert.equal(t('Parts (old) 2.0 (no licence): fetched, 3 symbol libraries, 0 footprint(s)'), 'Parts (old) 2.0 (sem licença): obtida, 3 biblioteca(s) de símbolos, 0 footprint(s)');
  const other = 'Parts 2.0 (MIT): fetched, 3 symbol libraries';
  assert.equal(t(other), other);
});

test('Move to ▸: a file\'s name with brackets, a tail, no full stop (#9482)', () => {
  assert.equal(t('Move to fpga: g (src/g (1).vhd → fpga/g (1).vhd).'), 'Mover para fpga: g (src/g (1).vhd → fpga/g (1).vhd).');
  assert.equal(t('Move to the bench: g (fpga/g.sch → src/g.sch); fpga/g.vhd removed: the bench has no HDL.'),
    'Mover para a bancada: g (fpga/g.sch → src/g.sch); fpga/g.vhd removido: a bancada não tem HDL.');
  assert.equal(t('Move to fpga: g (src/g.vhd → fpga/g.vhd)'), 'Move to fpga: g (src/g.vhd → fpga/g.vhd)', 'no full stop: not the message');
});

test('#10368 a top made for its board: one generic, several, translated (core/board-generics.js topForBoardText)', () => {
  const cases = [
    ["a/top.vhd: CLK_HZ = 100_000_000, the Numato Mimas V2's clock and inputs (the defaults of its generics).",
      'a/top.vhd: CLK_HZ = 100_000_000, o relógio e as entradas da Numato Mimas V2 (os valores por omissão dos seus genéricos).'],
    ["a/top.v: CLK_HZ = 100000000, BTN_LOW = 1, SW_LOW = 1, the Numato Mimas V2's clock and inputs (the defaults of its generics).",
      'a/top.v: CLK_HZ = 100000000, BTN_LOW = 1, SW_LOW = 1, o relógio e as entradas da Numato Mimas V2 (os valores por omissão dos seus genéricos).'],
    ["a/top.vhd: LED_LOW = true, AN_LOW = false, the EDGE Spartan 6's clock, inputs, LEDs and display (the defaults of its generics).",
      'a/top.vhd: LED_LOW = true, AN_LOW = false, o relógio, as entradas, os LEDs e o mostrador da EDGE Spartan 6 (os valores por omissão dos seus genéricos).'],
  ];
  for (const [en, pt] of cases) assert.equal(t(en), pt);
});

// #10368: the ', ' between two generics could be left out, so that '000 = ' was matched two ways, and a line of many of them
// backtracked exponentially, twice the time for each one more (CodeQL alert #278): with 2500, timeOf's minute never was enough
test('#10368 a top made for its board: a line of many "000 = " or ", 0 = 0" answered (CodeQL js/redos)', () => {
  for (const line of [`!: 0 = ${'000 = '.repeat(2500)}`, `!: 0 = 0${', 0 = 0'.repeat(2500)}`]) timeOf(() => assert.equal(t(line), line, 'no translation'));
});

// #10490: a line's free parts with a separator between them, each place of the separator tried with the rest of the line read
// again: the square of the line's length (the project's 'taken over' its cube). Each message translated as before, and its
// pattern alone on a line of many separators, 16 times as long: 16 times the time, not 256, whatever the machine's load (64
// the limit, the least of up to five runs, as above)
test('#10490 web/js/i18n.js\'s patterns of several free parts: translated, and in linear time on a line of many separators', async () => {
  const { LOCALES } = await import('../web/js/i18n.js');
  const many = (start, part) => (n) => `${start}${part.repeat(n)}`;
  const cases = [
    ["Xilinx ISE project: lab.xise (silinx.json's settings with it; lab.xise taken over old (1).xise, b.xise)",
      'Projeto Xilinx ISE: lab.xise (com as definições do silinx.json; lab.xise escolhido em vez de old (1).xise, b.xise)', many('Xilinx ISE project: a', " (silinx.json's settings with it; a taken over a")],
    ['Silinx project: a/silinx.json (silinx.json taken over lab (1).xise)', 'Projeto Silinx: a/silinx.json (silinx.json escolhido em vez de lab (1).xise)', many('Silinx project: a', ' (a taken over ')],
    ['Xilinx ISE project: lab (1).xise (lab (1).xise taken over b.xise)', 'Projeto Xilinx ISE: lab (1).xise (lab (1).xise escolhido em vez de b.xise)', many('Xilinx ISE project: a', ' (a taken over ')],
    ['LED3 = led<3> (pin N4)', 'LED3 = led<3> (pino N4)', many('a', ' = ')],
    ['BTN0 = rst (pin G12) — click to toggle', 'BTN0 = rst (pino G12) — clique para comutar', many('a', ' = a')],
    ['SW12: not connected', 'SW12: não ligado', many('A', '0')],
    ['SW0: sel(0) (P11) — click to toggle', 'SW0: sel(0) (P11) — clique para comutar', many('A', '0')],
    ['HSYNC every 26.41 µs (37.86 kHz): 31.8 µs (31.5 kHz) expected for 640×480 at 60 Hz', 'HSYNC a cada 26.41 µs (37.86 kHz): esperado 31,8 µs (31,5 kHz) em 640×480 a 60 Hz', many('HSYNC every ', 'a µs (')],
    ["'top' cannot be a schematic: its instance 'u1' takes the architecture 'a1' of 'add', and a block takes the last one, 'a2'.",
      "'top' não pode ser um esquemático: a sua instância 'u1' usa a arquitetura 'a1' de 'add', e um bloco usa a última, 'a2'.", many("'a' cannot be a schematic: its instance 'a", "' takes the architecture 'a' of 'a")],
    ["The project already has a module 'add' (src/it's (1).vhd).", "O projeto já tem um módulo 'add' (src/it's (1).vhd).", many("The project already has a module 'a", "' (")],
  ];
  for (const [en, pt, line] of cases) {
    assert.equal(t(en), pt);
    const [re] = LOCALES.pt.patterns.find(([x]) => x.test(en)), short = line(2500), long = line(40000), ms = { short: Infinity, long: Infinity };
    for (let i = 0; i < 5 && !(ms.long < 64 * ms.short); i++) {
      ms.short = Math.min(ms.short, timeOf(() => assert.equal(re.test(short), false)));
      ms.long = Math.min(ms.long, timeOf(() => assert.equal(re.test(long), false)));
    }
    assert.ok(ms.long < 64 * ms.short, `${en}: ${ms.short.toFixed(2)} ms, 16 times as long ${ms.long.toFixed(1)} ms`);
  }
});

test('#11712 a lone device named by its folder as the project opens, translated', () => {
  const at = 'its device basys2', as = 'as the folder that has its files';
  assert.equal(t(`Project "A": ${at} named main, ${as}, its version before kept.`), 'Projeto "A": o seu dispositivo basys2 passou a chamar-se main, como a pasta que tem os seus ficheiros, guardada antes a sua versão.');
  assert.equal(t(`ERROR: Project "A": ${at} not named main, ${as} (no room): left as they were, its version before kept.`), 'ERROR: Projeto "A": o seu dispositivo basys2 não passou a chamar-se main, como a pasta que tem os seus ficheiros (no room): ficaram como estavam, guardada antes a sua versão.');
  assert.equal(t(`ERROR: Project "A": ${at} not named main, ${as} (no room): not all put back, main/src/a.fsm.json (no room), its version before kept.`), 'ERROR: Projeto "A": o seu dispositivo basys2 não passou a chamar-se main, como a pasta que tem os seus ficheiros (no room): nem tudo foi reposto, main/src/a.fsm.json (no room), guardada antes a sua versão.');
});
