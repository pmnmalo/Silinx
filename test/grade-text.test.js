// The grading report in Portuguese (#9726, core/grade-text.js): each message of the grader with its translation, each pattern
// used by one and its words still in the code that says them; a real wrong submission's report and a class's in both
// languages; a line of a compiler, a design or a program kept as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERDICTS, gradeTests, summarize, referenceVectors } from '../core/grade.js';
import { textReport, csvReport } from '../core/grade-report.js';
import { classSummary, classText } from '../core/grade-class.js';
import { MESSAGES_PT, messageText, verdictName } from '../core/grade-text.js';
import { COUNTER_V, counterExercise, hdl } from './grade-fixtures.mjs';

const SAID = [
  ['VHDL is not allowed in this exercise', 'VHDL não é permitido neste exercício'],
  ['a drawing of kind \'fsm\' is not allowed in this exercise', 'um desenho do tipo \'fsm\' não é permitido neste exercício'],
  ['the submission has no HDL source and no drawing', 'a submissão não tem ficheiros HDL nem desenhos'],
  ['the FPGA\'s primitives (UNISIM) are not allowed in this exercise', 'as primitivas da FPGA (UNISIM) não são permitidas neste exercício'],
  ['the submission defines tb, a name of the exercise\'s own', 'a submissão define tb, um nome do próprio exercício'],
  ['the submission has no module counter4', 'a submissão não tem o módulo counter4'],
  ['module m has no port q', 'o módulo m não tem o porto q'],
  ['module m has a port z more', 'o módulo m tem um porto a mais, z'],
  ['counter4 has no port q', 'counter4 não tem o porto q'],
  ['counter4 has a port z the statement does not have', 'counter4 tem um porto z que o enunciado não tem'],
  ['port q of counter4 is an input, not an output', 'o porto q de counter4 é uma entrada, não uma saída'],
  ['port q of m is an in port, not out', 'o porto q de m é uma entrada, não uma saída'],
  ['port q of counter4 is 1 bit wide, not 4', 'o porto q de counter4 tem 1 bit(s) de largura, não 4'],
  ['port q of m is 3 bit(s) wide, not 4', 'o porto q de m tem 3 bit(s) de largura, não 4'],
  ['the submission cannot be read: larger than 20 MB', 'a submissão não pode ser lida: mais de 20 MB'],
  ['the submission cannot be read: src/a.v is a symbolic link', 'a submissão não pode ser lida: src/a.v é uma ligação simbólica'],
  ['the submission is a symbolic link', 'a submissão é uma ligação simbólica'],
  ['the submission is larger than 20 MB', 'a submissão tem mais de 20 MB'],
  ['larger than 20 MB', 'mais de 20 MB'],
  ['the submission has more than 500 files', 'a submissão tem mais de 500 ficheiros'],
  ['no such file or folder', 'o ficheiro ou a pasta não existe'],
  ['not a project folder or a zip', 'não é a pasta de um projeto nem um zip'],
  ['no Silinx project (silinx.json not found)', 'sem projeto do Silinx (silinx.json não encontrado)'],
  ['silinx.json is not JSON: Unexpected token', 'silinx.json não é JSON: Unexpected token'],
  ['silinx.json is not a project', 'silinx.json não é um projeto'],
  ['not run', 'não executado'],
  ['the test took more than 10 s', 'o teste demorou mais de 10 s'],
  ['the test took more than 60 s: by then 118.52 ms of its 200 ms had been simulated (a shorter run is needed, or a longer time limit)', 'o teste demorou mais de 60 s: até aí tinham sido simulados 118.52 ms dos seus 200 ms (é precisa uma execução mais curta, ou um limite de tempo maior)'],
  ['the simulation needed more than 256 MB', 'a simulação precisou de mais de 256 MB'],
  ['the program\'s run needed more than 256 MB', 'a execução do programa precisou de mais de 256 MB'],
  ['compiling the design took more than 10 s', 'compilar o desenho demorou mais de 10 s'],
  ['compiling the program needed more than 256 MB', 'compilar o programa precisou de mais de 256 MB'],
  ['making the submission ready again took more than 20 s', 'preparar de novo a submissão demorou mais de 20 s'],
  ['the grading stopped: exit 1', 'a avaliação parou: exit 1'],
  ['delta cycle limit (1000) exceeded (the delta cycle limit)', 'delta cycle limit (1000) exceeded (o limite de ciclos delta)'],
  ['the simulation took more than 5000 steps (at 12.5 ns)', 'a simulação teve mais de 5000 passos (aos 12.5 ns)'],
  ['the design stopped the simulation at 30 ns, before cycle 2', 'o desenho parou a simulação aos 30 ns, antes do ciclo 2'],
  ['the design stopped the simulation at 30 ns (src/a.v line 4)', 'o desenho parou a simulação aos 30 ns (src/a.v linha 4)'],
  ['the design stopped the simulation at 30 ns', 'o desenho parou a simulação aos 30 ns'],
  ['cycle 3 (vectors line 6): q is 0011, expected 0010', 'ciclo 3 (linha 6 dos vetores): q é 0011, esperado 0010'],
  ['with the test bench: no module tb', 'com o banco de teste: não há o módulo tb'],
  ['no module tb', 'não há o módulo tb'],
  ['the test bench did not reach its end (\'done\') in 1000 ns', 'o banco de teste não chegou ao fim (\'done\') em 1000 ns'],
  ['the simulation failed: boom', 'a simulação falhou: boom'],
  ['the exercise: an equivalence test needs the reference design', 'o exercício: um teste de equivalência precisa do desenho de referência'],
  ['an equivalence test needs the reference design', 'um teste de equivalência precisa do desenho de referência'],
  ['the reference\'s outputs are not computed', 'as saídas da referência não estão calculadas'],
  ['the synthesis tests run where the open synthesis is (silinx grade, the server)', 'os testes de síntese são executados onde há a síntese aberta (silinx grade, o servidor)'],
  ['the synthesis inferred 2 latches', 'a síntese inferiu 2 latch(es)'],
  ['the synthesis failed', 'a síntese falhou'],
  ['this exercise allows no warning', 'este exercício não permite avisos'],
  ['12 LUTs, at most 8', '12 LUTs, no máximo 8'],
  ['the slices are not checked here: nextpnr\'s chip database of xc3s250e is not in this installation and could not be downloaded (offline)', 'as slices não são verificadas aqui: a base de dados do nextpnr do xc3s250e não está nesta instalação e não pôde ser descarregada (offline)'],
  ['the equivalence tests run where Yosys is (silinx grade, the server, the page)', 'os testes de equivalência são executados onde há o Yosys (silinx grade, o servidor, a página)'],
  ['the equivalence check could not run: boom', 'a verificação da equivalência não pôde ser executada: boom'],
  ['the synthesis could not run: boom', 'a síntese não pôde ser executada: boom'],
  ['equivalent to the reference for every input sequence (proved by ABC\'s SAT solver)', 'equivalente à referência para todas as sequências de entrada (provado pelo SAT do ABC)'],
  ['equivalent to the reference for every input sequence (proved by induction over 4 clock cycle(s))', 'equivalente à referência para todas as sequências de entrada (provado por indução em 4 ciclo(s) de relógio)'],
  ['no difference from the reference in the first 10 clock cycle(s) (not proved beyond them)', 'nenhuma diferença da referência no(s) primeiro(s) 10 ciclo(s) de relógio (não provado para lá deles)'],
  ['cycle 2: q is 01, expected 10, z is 1, expected 0', 'ciclo 2: q é 01, esperado 10, z é 1, esperado 0'],
  ['the inputs, cycle by cycle: 1: en=1; 2: en=0', 'as entradas, ciclo a ciclo: 1: en=1; 2: en=0'],
  ['the submission has 2 devices on the Arduino Uno (a, b): this exercise grades one', 'a submissão tem 2 dispositivos na Arduino Uno (a, b): este exercício avalia um'],
  ['the submission\'s device is n1, on the Micro:bit; n2, on the Pico: this exercise is for the Arduino Uno', 'o dispositivo da submissão é n1, na Micro:bit; n2, na Pico: este exercício é para a Arduino Uno'],
  ['the submission has no Arduino Uno on its bench', 'a submissão não tem Arduino Uno na bancada'],
  ['the submission\'s program is CircuitPython\'s: this exercise grades MicroPython', 'o programa da submissão é de CircuitPython: este exercício avalia MicroPython'],
  ['the submission\'s program is MicroPython\'s: this exercise grades CircuitPython', 'o programa da submissão é de MicroPython: este exercício avalia CircuitPython'],
  ['zybo: no program of its processing system, which this exercise\'s device runs', 'zybo: sem programa do seu sistema de processamento, que o dispositivo deste exercício executa'],
  ['zybo: a program of its processing system, which this exercise\'s device does not run', 'zybo: um programa do seu sistema de processamento, que o dispositivo deste exercício não executa'],
  ['uno: no program in its folder uno/', 'uno: sem programa na sua pasta uno/'],
  ['the program could not be built here: no compiler for it', 'o programa não pôde ser compilado aqui: no compiler for it'],
  ['the program could not be run: boom', 'o programa não pôde ser executado: boom'],
  ['the program stopped at 20 ms (halt)', 'o programa parou aos 20 ms (halt)'],
  ['at 20 ms: the serial port has not sent "OK" (it has sent nothing)', 'aos 20 ms: a porta série não enviou "OK" (enviou nada)'],
  ['at 20 ms: the serial port has not sent anything like /OK/ (it has sent "KO")', 'aos 20 ms: a porta série não enviou nada como /OK/ (enviou "KO")'],
  ['at 20 ms: D13 is 0, expected 1', 'aos 20 ms: D13 é 0, esperado 1'],
  ['WARNING: a line', 'AVISO: a line'],
  ['WARNING: zybo_ps: gcd, in the PL, had not finished when the run ended: started at 0.9 µs, its ap_done still 0 at 2000 µs (a function that never ends, or a run too short)',
    'AVISO: zybo_ps: gcd, na PL, não tinha terminado quando a simulação terminou: iniciada aos 0.9 µs, o seu ap_done ainda a 0 aos 2000 µs (uma função que nunca termina, ou uma simulação demasiado curta)'],
  ['the project\'s board is not set, not \'basys2\'', 'a placa do projeto não está definida, não é \'basys2\''],
  ['the project\'s top module is \'a\', not \'b\'', 'o módulo de topo do projeto é \'a\', não é \'b\''],
  ['the project has no test bench (its simulation top)', 'o projeto não tem banco de teste (o seu topo de simulação)'],
  ['the project has no top module', 'o projeto não tem módulo de topo'],
  ['the project has no constraints file', 'o projeto não tem ficheiro de restrições'],
  ['the project has no file src/a.v', 'o projeto não tem o ficheiro src/a.v'],
  ['src/a.v has nothing like \'always\'', 'src/a.v não tem nada como \'always\''],
  ['module m does not compile: "a.v" Line 1: x', 'o módulo m não compila: "a.v" Line 1: x'],
  ['there is no module m', 'não há o módulo m'],
  ['there is no signal uut/q in tb', 'não há o sinal uut/q em tb'],
  ['Check Syntax of m fails: no module m', 'o Check Syntax de m falha: não há o módulo m'],
  ['the simulation of tb does not start: no module tb', 'a simulação de tb não começa: não há o módulo tb'],
  ['the simulation of tb did not reach 100 ns in 1000 time steps (it stopped at 40 ns)', 'a simulação de tb não chegou aos 100 ns em 1000 passos de tempo (parou aos 40 ns)'],
  ['q is not set at 10 ns, not 1', 'q não tem valor aos 10 ns, não 1'],
  ['q is 0 at 10 ns, not 1', 'q é 0 aos 10 ns, não 1'],
  ['the simulation printed nothing like \'done\'', 'a simulação não escreveu nada como \'done\''],
  ['the simulation reported an error at 10 ns: x', 'a simulação deu um erro aos 10 ns: x'],
  ['src/a.fsm.json is not a drawing Silinx reads', 'src/a.fsm.json não é um desenho que o Silinx leia'],
  ['no warning of Check Syntax like \'x\'', 'nenhum aviso do Check Syntax como \'x\''],
  ['another warning of src/a.fsm.json: x', 'outro aviso de src/a.fsm.json: x'],
  ['a warning of Check Syntax: "a.v" Line 1: x', 'um aviso do Check Syntax: "a.v" Line 1: x'],
  ['a.ucf cannot be read: x', 'a.ucf não pode ser lido: x'],
  ['led<0> has no pin in a.ucf', 'led<0> não tem pino em a.ucf'],
  ['led<0> is on the pin M5, not M11', 'led<0> está no pino M5, não no M11'],
  ['check 1 (process): a process check is a guided lab\'s: grading runs its own synthesis test ("kind": "synthesis")', 'verificação 1 (process): uma verificação de processo é de um laboratório guiado: a avaliação executa o seu próprio teste de síntese ("kind": "synthesis")'],
  ['check 2 (x): "check": one of project, file', 'verificação 2 (x): "check": um de project, file'],
  // a bench of several devices (#7894)
  ['the submission has no bench', 'a submissão não tem bancada'],
  ['the submission\'s bench has no device fpga (Digilent Basys2)', 'a bancada da submissão não tem o dispositivo fpga (Digilent Basys2)'],
  ['the submission\'s device uno is on the Arduino Nano: this exercise\'s is on the Arduino Uno', 'o dispositivo uno da submissão está na Arduino Nano: o deste exercício está na Arduino Uno'],
  ['the submission\'s bench has a device the exercise has not: extra (Arduino Uno)', 'a bancada da submissão tem um dispositivo que o exercício não tem: extra (Arduino Uno)'],
  ['fpga: no top module', 'fpga: sem módulo de topo'],
  ['zybo: no top module, which its PS register map zybo/m.regs.json needs', 'zybo: sem módulo de topo, de que o seu mapa de registos do PS zybo/m.regs.json precisa'],
  ...[['PS program', 'programa do PS'], ['EMIO lines', 'linhas EMIO'], ['PS program and no EMIO lines', 'programa do PS nem linhas EMIO']].map(([en, pt]) => [`zybo: no top module, and a Zynq without one needs a PS program and EMIO lines: it has no ${en}`,
    `zybo: sem módulo de topo, e um Zynq sem ele precisa de um programa do PS e de linhas EMIO: não tem ${pt}`]),
  ['the FPGAs of a bench run where Yosys is', 'as FPGAs de uma bancada são executadas onde há o Yosys'],
  ['fpga: its module does not compile for the simulation: x', 'fpga: o seu módulo não compila para a simulação: x'],
  ['the bench cannot run: fpga: no port \'JA2\'', 'a bancada não pode ser executada: fpga: no port \'JA2\''],
  ['the test cannot run on the bench: x', 'o teste não pode ser executado na bancada: x'],
  ['at 20 ms: the terminal pc has not received "no" (it has received "ok")', 'aos 20 ms: o terminal pc não recebeu "no" (recebeu "ok")'],
  ['the bench\'s run needed more than 1024 MB', 'a execução da bancada precisou de mais de 1024 MB'],
  ['compiling the bench took more than 60 s', 'compilar a bancada demorou mais de 60 s'],
  ['the bench could not be run: x', 'a bancada não pôde ser executada: x'],
  ['the bench stopped at 3 ms (x)', 'a bancada parou aos 3 ms (x)'],
];

test('#9726 each message of the grader in Portuguese; each pattern used by one, its words in the code that says them', () => {
  const used = new Set();
  for (const [en, pt] of SAID) {
    assert.equal(messageText(en, 'pt'), pt);
    assert.equal(messageText(en), en);
    used.add(MESSAGES_PT.find(([re]) => re.test(en))[0]);
  }
  assert.deepEqual(MESSAGES_PT.filter(([re]) => !used.has(re)).map(([re]) => re.source), []);
  const dirs = [['core', /^(grade(?!-text).*|labs-check|verify|zynq-pl-slaves)\.js$/], ['server', /^grade.*\.js$/]];
  const code = dirs.flatMap(([d, re]) => fs.readdirSync(d).filter(f => re.test(f)).map(f => fs.readFileSync(`${d}/${f}`, 'utf8'))).join('\n').replace(/\\'/g, '\'');
  for (const [re] of MESSAGES_PT) {
    // (the pattern's longest run of plain words)
    const words = re.source.split(/\\.|\(\?:|[()|^$?*+.[\]]/).map(w => (w.startsWith(':') ? w.slice(1) : w).trim()).sort((a, b) => b.length - a.length)[0];
    assert.ok(words.length > 2 && code.includes(words), `${re.source}: "${words}" is in no message of the grader`);
  }
});

test('#9726 each verdict\'s name; a line of a compiler, a design or a program as it was printed', () => {
  for (const code of Object.keys(VERDICTS)) {
    assert.equal(verdictName(code), VERDICTS[code]);
    assert.notEqual(verdictName(code, 'pt'), VERDICTS[code]);
  }
  for (const m of ['"src/counter4.v" Line 1: Input <en> is never used.', 'q wrong at 30 ns (tb.v line 9)', 'uno.ino:3:1: error: expected \';\'']) assert.equal(messageText(m, 'pt'), m);
});

test('#9726 a wrong submission\'s report and its class in Portuguese; the result, its CSV and the English report unchanged', async () => {
  const ex = counterExercise();
  const r = summarize(ex, 'rui', await gradeTests(ex, hdl(COUNTER_V.replace('else if (en) q', 'else q')), { vectors: { random: referenceVectors(ex, ex.tests[1]) } }));
  const before = JSON.stringify(r), csv = csvReport([r], ex), en = textReport(r, { teacher: true });
  const title = ex.tests[0].title?.pt ?? ex.tests[0].title;
  assert.equal(textReport(r, { lang: 'pt', ex }), [
    'rui: 30 / 100 pontos (Resposta Errada)',
    '  AVISO: "src/counter4.v" Line 1: Input <en> is never used.',
    `  - count (${title}): WA Resposta Errada, 0 / 30`,
    '      ciclo 3 (linha 6 dos vetores): q é 0011, esperado 0010',
    '      ciclo  rst  en  q (esperado / obtido)',
    '          0  1  0  0000 / 0000',
    '          1  0  1  0001 / 0001',
    '          2  0  1  0010 / 0010',
    '          3  0  0  0010 / 0011 <',
    '          4  0  1  0011 / 0100 <',
    '  - random: WA Resposta Errada, 0 / 40 [escondido]',
    '  + bench: AC Aceite, 30 / 30 [escondido]',
    '',
  ].join('\n'));
  assert.deepEqual([JSON.stringify(r), csvReport([r], ex), textReport(r, { teacher: true })], [before, csv, en]);
  assert.equal(classText(classSummary([r], ex), 'Contador', { lang: 'pt', ex }), `Contador: 1 aluno(s), 0 Aceite(s), média 30 / 100 pontos
Os testes, o mais fraco primeiro:
  count (${title}): 0 / 1 Aceite(s) (0%), mais frequente WA Resposta Errada (1)
  random: 0 / 1 Aceite(s) (0%), mais frequente WA Resposta Errada (1) [escondido]
  bench: 1 / 1 Aceite(s) (100%) [escondido]
Os alunos:
  rui: 30 / 100 (WA) count=WA random=WA bench=AC
`);
  // (a hidden test's messages: the teacher's only, in Portuguese too)
  const ce = summarize(ex, 'eva', await gradeTests(ex, hdl('module counter5(input clk);\nendmodule\n'), {}));
  assert.equal(textReport(ce, { lang: 'pt', ex }).split('\n').slice(0, 3).join('\n'), 'eva: 0 / 100 pontos (Erro de Interface)\n  Erro de Interface:\n    a submissão não tem o módulo counter4');
});
