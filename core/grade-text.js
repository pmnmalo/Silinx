// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The grading report's texts in Portuguese (#9726), for the MCP server's `grade` with language pt (core/grade-report.js
// textReport, core/grade-class.js classText): the verdicts' names and the grader's own messages. A result keeps its
// messages in English, as its CSV, its JSON, the page's console and the Classroom's issue have them: only the text answered is
// translated, a message by its whole line. A compiler's, a simulator's or a program's own line stays as it was printed.
// Isomorphic, no imports but the verdicts.
import { VERDICTS } from './grade-format.js';

const VERDICTS_PT = {
  AC: 'Aceite', WA: 'Resposta Errada', CE: 'Erro de Compilação', IE: 'Erro de Interface', NS: 'Não Sintetizável', LI: 'Latch Inferido',
  TLE: 'Limite de Tempo Excedido', MLE: 'Limite de Memória Excedido', RE: 'Erro de Execução', RL: 'Limite de Recursos / Tempos', GE: 'Erro da Avaliação',
};
/** A verdict's name in `lang`. */
export const verdictName = (code, lang = 'en') => (lang === 'pt' && VERDICTS_PT[code]) || VERDICTS[code];

// the reports' own words
const WORDS = {
  en: { points: 'points', visible: 'the visible tests', warning: 'WARNING', notRun: 'not run', hidden: 'hidden', cycle: 'cycle', compared: 'expected / obtained',
    students: 'student(s)', accepted: 'Accepted', mean: 'mean', weakest: 'The tests, the weakest first:', oftenest: 'most often', list: 'The students:' },
  pt: { points: 'pontos', visible: 'os testes visíveis', warning: 'AVISO', notRun: 'não executado', hidden: 'escondido', cycle: 'ciclo', compared: 'esperado / obtido',
    students: 'aluno(s)', accepted: 'Aceite(s)', mean: 'média', weakest: 'Os testes, o mais fraco primeiro:', oftenest: 'mais frequente', list: 'Os alunos:' },
};
export const wordsOf = lang => WORDS[lang] || WORDS.en;

const SIDE = { 'an input': 'uma entrada', 'an output': 'uma saída', 'an inout': 'uma entrada e saída', 'an in': 'uma entrada', 'an out': 'uma saída', not: 'sem direção', in: 'uma entrada', out: 'uma saída', inout: 'uma entrada e saída' };
const PROVED = {
  'signal by signal by induction, the signals matched by name': 'sinal a sinal por indução, os sinais emparelhados pelo nome',
  'by an inductive invariant, ABC\'s pdr': 'por um invariante indutivo, o pdr do ABC',
  'every reachable state explored, ABC\'s bmc3': 'todos os estados alcançáveis explorados, o bmc3 do ABC',
  'by ABC\'s SAT solver': 'pelo SAT do ABC',
};
const proved = s => PROVED[s] ?? s.replace(/^by induction over (\d+) clock cycle\(s\)$/, 'por indução em $1 ciclo(s) de relógio');
const LACKS = { 'PS program': 'programa do PS', 'EMIO lines': 'linhas EMIO', 'PS program and no EMIO lines': 'programa do PS nem linhas EMIO' };
const SETTING = { 'top module': 'módulo de topo', 'test bench': 'banco de teste', board: 'placa', device: 'dispositivo' };
const warningOf = s => s.replace(/^warning of Check Syntax/, 'aviso do Check Syntax').replace(/^warning of /, 'aviso de ');

// [the whole message, its translation]; a message held in another (`the exercise: …`) translated too
export const MESSAGES_PT = [
  // the design (core/grade-design.js)
  [/^a drawing of kind '(.*)' is not allowed in this exercise$/, 'um desenho do tipo \'$1\' não é permitido neste exercício'],
  [/^(.+) is not allowed in this exercise$/, '$1 não é permitido neste exercício'],
  [/^the submission has no HDL source and no drawing$/, 'a submissão não tem ficheiros HDL nem desenhos'],
  [/^the FPGA's primitives \(UNISIM\) are not allowed in this exercise$/, 'as primitivas da FPGA (UNISIM) não são permitidas neste exercício'],
  [/^the submission defines (\S+), a name of the exercise's own$/, 'a submissão define $1, um nome do próprio exercício'],
  [/^the submission has no module (\S+)$/, 'a submissão não tem o módulo $1'],
  [/^module (\S+) has no port (\S+)$/, 'o módulo $1 não tem o porto $2'],
  [/^module (\S+) has a port (\S+) more$/, 'o módulo $1 tem um porto a mais, $2'],
  [/^(\S+) has no port (\S+)$/, '$1 não tem o porto $2'],
  [/^(\S+) has a port (\S+) the statement does not have$/, '$1 tem um porto $2 que o enunciado não tem'],
  [/^port (\S+) of (\S+) is (an \w+), not (an \w+)$/, (_, p, m, a, b) => `o porto ${p} de ${m} é ${SIDE[a] ?? a}, não ${SIDE[b] ?? b}`],
  [/^port (\S+) of (\S+) is (an \w+|not) port, not (\w+)$/, (_, p, m, a, b) => `o porto ${p} de ${m} é ${SIDE[a] ?? a}, não ${SIDE[b] ?? b}`],
  [/^port (\S+) of (\S+) is (\d+) bit(?:s|\(s\))? wide, not (\d+)$/, 'o porto $1 de $2 tem $3 bit(s) de largura, não $4'],
  // the submission read (server/grade.js)
  [/^the submission cannot be read: (.*)$/s, (_, m) => `a submissão não pode ser lida: ${messageText(m, 'pt')}`],
  [/^(.+) is a symbolic link$/, (_, a) => `${a === 'the submission' ? 'a submissão' : a} é uma ligação simbólica`],
  [/^(.+) is larger than (\d+) MB$/, (_, a, n) => `${a === 'the submission' ? 'a submissão' : a} tem mais de ${n} MB`],
  [/^larger than (\d+) MB$/, 'mais de $1 MB'],
  [/^the submission has more than (\d+) files$/, 'a submissão tem mais de $1 ficheiros'],
  [/^no such file or folder$/, 'o ficheiro ou a pasta não existe'],
  [/^not a project folder or a zip$/, 'não é a pasta de um projeto nem um zip'],
  [/^no Silinx project \(silinx\.json not found\)$/, 'sem projeto do Silinx (silinx.json não encontrado)'],
  [/^silinx\.json is not JSON: (.*)$/s, 'silinx.json não é JSON: $1'],
  [/^silinx\.json is not a project$/, 'silinx.json não é um projeto'],
  // the limits
  [/^not run$/, 'não executado'],
  [/^the test took more than ([\d.]+) s$/, 'o teste demorou mais de $1 s'],
  [/^the test took more than ([\d.]+) s: by then ([\d.]+) ms of its ([\d.]+) ms had been simulated \(a shorter run is needed, or a longer time limit\)$/, 'o teste demorou mais de $1 s: até aí tinham sido simulados $2 ms dos seus $3 ms (é precisa uma execução mais curta, ou um limite de tempo maior)'],
  [/^the (bench's run|program's run|simulation) needed more than (\d+) MB$/, (_, w, n) => `a ${w === 'simulation' ? 'simulação' : `execução ${w.startsWith('bench') ? 'da bancada' : 'do programa'}`} precisou de mais de ${n} MB`],
  [/^compiling the (bench|program|design) (needed|took) more than ([\d.]+ (?:MB|s))$/, (_, w, v, n) => `compilar ${w === 'bench' ? 'a bancada' : w === 'program' ? 'o programa' : 'o desenho'} ${v === 'needed' ? 'precisou de' : 'demorou'} mais de ${n}`],
  [/^making the submission ready again took more than ([\d.]+) s$/, 'preparar de novo a submissão demorou mais de $1 s'],
  [/^the grading stopped: (.*)$/s, 'a avaliação parou: $1'],
  // the simulations (core/grade-sim.js)
  [/^(.*) \(the delta cycle limit\)$/s, '$1 (o limite de ciclos delta)'],
  [/^the simulation took more than (\d+) steps \(at ([\d.]+) ns\)$/, 'a simulação teve mais de $1 passos (aos $2 ns)'],
  [/^the design stopped the simulation at ([\d.]+) ns, before cycle (\d+)$/, 'o desenho parou a simulação aos $1 ns, antes do ciclo $2'],
  [/^the design stopped the simulation at ([\d.]+) ns(?: \((.*?)(?: line (\d+))?\))?$/, (_, t, f, l) => `o desenho parou a simulação aos ${t} ns${f ? ` (${f}${l ? ` linha ${l}` : ''})` : ''}`],
  [/^cycle (\d+) \(vectors line (\d+)\): (\S+) is (\S+), expected (\S+)$/, 'ciclo $1 (linha $2 dos vetores): $3 é $4, esperado $5'],
  [/^with the test bench: (.*)$/s, (_, m) => `com o banco de teste: ${messageText(m, 'pt')}`],
  [/^no module (\S+)$/, 'não há o módulo $1'],
  [/^the test bench did not reach its end \('(.*)'\) in ([\d.e+]+) ns$/s, 'o banco de teste não chegou ao fim (\'$1\') em $2 ns'],
  [/^the simulation failed: (.*)$/s, 'a simulação falhou: $1'],
  // the exercise's own problems
  [/^the exercise: (.*)$/s, (_, m) => `o exercício: ${messageText(m, 'pt')}`],
  [/^an equivalence test needs the reference design$/, 'um teste de equivalência precisa do desenho de referência'],
  [/^the reference's outputs are not computed$/, 'as saídas da referência não estão calculadas'],
  // the synthesis and the equivalence (core/grade.js)
  [/^the synthesis tests run where the open synthesis is \(silinx grade, the server\)$/, 'os testes de síntese são executados onde há a síntese aberta (silinx grade, o servidor)'],
  [/^the synthesis inferred (\d+) latch(?:es)?$/, 'a síntese inferiu $1 latch(es)'],
  [/^the synthesis failed$/, 'a síntese falhou'],
  [/^this exercise allows no warning$/, 'este exercício não permite avisos'],
  [/^(\d+) (LUTs|flip-flops|slices), at most (\d+)$/, '$1 $2, no máximo $3'],
  [/^the slices are not checked here: nextpnr's chip database of (\S+) is not in this installation and could not be downloaded \((.*)\)$/s, 'as slices não são verificadas aqui: a base de dados do nextpnr do $1 não está nesta instalação e não pôde ser descarregada ($2)'],
  [/^the equivalence tests run where Yosys is \(silinx grade, the server, the page\)$/, 'os testes de equivalência são executados onde há o Yosys (silinx grade, o servidor, a página)'],
  [/^the (synthesis|equivalence check) could not run: (.*)$/s, (_, w, m) => `a ${w === 'synthesis' ? 'síntese' : 'verificação da equivalência'} não pôde ser executada: ${m}`],
  [/^equivalent to the reference for every input sequence \(proved (.*)\)$/, (_, how) => `equivalente à referência para todas as sequências de entrada (provado ${proved(how)})`],
  [/^no difference from the reference in the first (\d+) clock cycle\(s\) \(not proved beyond them\)$/, 'nenhuma diferença da referência no(s) primeiro(s) $1 ciclo(s) de relógio (não provado para lá deles)'],
  [/^cycle (\d+): (\S+ is \S+, expected \S+(?:, \S+ is \S+, expected \S+)*)$/, (_, k, m) => `ciclo ${k}: ${m.replace(/(\S+) is (\S+), expected (\S+)/g, '$1 é $2, esperado $3')}`],
  [/^the inputs, cycle by cycle: (.*)$/s, 'as entradas, ciclo a ciclo: $1'],
  // a processor board's program (core/grade-program.js)
  [/^the submission has (\d+) devices on the (.+) \((.*)\): this exercise grades one$/, 'a submissão tem $1 dispositivos na $2 ($3): este exercício avalia um'],
  [/^the submission's device is (.*): this exercise is for the (.+)$/, (_, m, b) => `o dispositivo da submissão é ${m.replace(/, on the /g, ', na ')}: este exercício é para a ${b}`],
  [/^the submission has no (.+) on its bench$/, 'a submissão não tem $1 na bancada'],
  [/^the submission's program is (MicroPython|CircuitPython)'s: this exercise grades (MicroPython|CircuitPython)$/, 'o programa da submissão é de $1: este exercício avalia $2'],
  [/^(\S+): no program in its folder (\S+)$/, '$1: sem programa na sua pasta $2'],
  [/^the program could not be (built|run)( here)?: (.*)$/s, (_, w, h, m) => `o programa não pôde ser ${w === 'built' ? 'compilado' : 'executado'}${h ? ' aqui' : ''}: ${m}`],
  [/^the program stopped at (\S+ \S+) \((.*)\)$/s, 'o programa parou aos $1 ($2)'],
  [/^at (\S+ \S+): the serial port has not sent (anything like )?(.*) \(it has sent (.*)\)$/s, (_, t, like, want, got) => `aos ${t}: a porta série não enviou ${like ? 'nada como ' : ''}${want} (enviou ${got === 'nothing' ? 'nada' : got})`],
  [/^at (\S+ \S+): (\S+) is (\S+), expected (\S+)$/, 'aos $1: $2 é $3, esperado $4'],
  // a bench of several devices (core/grade-bench.js)
  [/^the submission has no bench$/, 'a submissão não tem bancada'],
  [/^the submission's bench has no device (\S+) \((.*)\)$/, 'a bancada da submissão não tem o dispositivo $1 ($2)'],
  [/^the submission's device (\S+) is on the (.+): this exercise's is on the (.+)$/, 'o dispositivo $1 da submissão está na $2: o deste exercício está na $3'],
  [/^the submission's bench has a device the exercise has not: (\S+) \((.*)\)$/, 'a bancada da submissão tem um dispositivo que o exercício não tem: $1 ($2)'],
  [/^(\S+): no top module$/, '$1: sem módulo de topo'],
  [/^(\S+): no top module, which its PS register map (\S+) needs$/, '$1: sem módulo de topo, de que o seu mapa de registos do PS $2 precisa'],
  [/^(\S+): no top module, and a Zynq without one needs a PS program and EMIO lines: it has no (.*)$/, (_, n, lacks) => `${n}: sem módulo de topo, e um Zynq sem ele precisa de um programa do PS e de linhas EMIO: não tem ${LACKS[lacks] ?? lacks}`],
  [/^(\S+): no program of its processing system, which this exercise's device runs$/, '$1: sem programa do seu sistema de processamento, que o dispositivo deste exercício executa'],
  [/^(\S+): a program of its processing system, which this exercise's device does not run$/, '$1: um programa do seu sistema de processamento, que o dispositivo deste exercício não executa'],
  [/^the FPGAs of a bench run where Yosys is$/, 'as FPGAs de uma bancada são executadas onde há o Yosys'],
  [/^(\S+): its module does not compile for the simulation: (.*)$/s, '$1: o seu módulo não compila para a simulação: $2'],
  [/^the bench cannot run: (.*)$/s, 'a bancada não pode ser executada: $1'],
  [/^the test cannot run on the bench: (.*)$/s, 'o teste não pode ser executado na bancada: $1'],
  [/^at (\S+ \S+): the terminal (\S+) has not received (anything like )?(.*) \(it has received (.*)\)$/s, (_, t, term, like, want, got) => `aos ${t}: o terminal ${term} não recebeu ${like ? 'nada como ' : ''}${want} (${got === 'nothing' ? 'não recebeu nada' : `recebeu ${got}`})`],
  [/^the bench could not be run( here)?: (.*)$/s, (_, h, m) => `a bancada não pôde ser executada${h ? ' aqui' : ''}: ${m}`],
  [/^the bench stopped at (\S+ \S+) \((.*)\)$/s, 'a bancada parou aos $1 ($2)'],
  // (a Zynq's program waiting for its function in the PL, #9996: core/zynq-pl-slaves.js unfinished)
  [/^WARNING: (\w+): (\w+), in the PL, had not finished when the run ended: started at (\S+) µs, its ap_done still 0 at (\S+) µs \(a function that never ends, or a run too short\)$/,
    'AVISO: $1: $2, na PL, não tinha terminado quando a simulação terminou: iniciada aos $3 µs, o seu ap_done ainda a 0 aos $4 µs (uma função que nunca termina, ou uma simulação demasiado curta)'],
  [/^WARNING: (.*)$/s, 'AVISO: $1'],
  // the guided labs' checks (core/labs-check.js)
  [/^the project's (top module|test bench|board|device) is (not set|'.*'), not '(.*)'$/, (_, k, have, want) => `${k === 'board' ? 'a' : 'o'} ${SETTING[k]} do projeto ${have === 'not set' ? 'não está definid' + (k === 'board' ? 'a' : 'o') : `é ${have}`}, não é '${want}'`],
  [/^the project has no test bench \(its simulation top\)$/, 'o projeto não tem banco de teste (o seu topo de simulação)'],
  [/^the project has no top module$/, 'o projeto não tem módulo de topo'],
  [/^the project has no constraints file$/, 'o projeto não tem ficheiro de restrições'],
  [/^the project has no file (.+)$/, 'o projeto não tem o ficheiro $1'],
  [/^(.+) has nothing like '(.*)'$/s, '$1 não tem nada como \'$2\''],
  [/^module (\S+) does not compile: (.*)$/s, 'o módulo $1 não compila: $2'],
  [/^there is no module (\S+)$/, 'não há o módulo $1'],
  [/^there is no signal (\S+) in (\S+)$/, 'não há o sinal $1 em $2'],
  [/^Check Syntax of (\S+) fails: (.*)$/s, (_, t, m) => `o Check Syntax de ${t} falha: ${messageText(m, 'pt')}`],
  [/^the simulation of (\S+) does not start: (.*)$/s, (_, t, m) => `a simulação de ${t} não começa: ${messageText(m, 'pt')}`],
  [/^the simulation of (\S+) did not reach ([\d.e+]+) ns in (.*) \(it stopped at ([\d.]+) ns\)$/, (_, t, n, l, at) => `a simulação de ${t} não chegou aos ${n} ns em ${l.replace(/ time steps$/, ' passos de tempo')} (parou aos ${at} ns)`],
  [/^(\S+) is (not set|\S+) at ([\d.]+) ns, not (\S+)$/, (_, s, have, t, want) => `${s} ${have === 'not set' ? 'não tem valor' : `é ${have}`} aos ${t} ns, não ${want}`],
  [/^the simulation printed nothing like '(.*)'$/s, 'a simulação não escreveu nada como \'$1\''],
  [/^the simulation reported an error at ([\d.]+) ns: (.*)$/s, 'a simulação deu um erro aos $1 ns: $2'],
  [/^(\S+) is not a drawing Silinx reads$/, '$1 não é um desenho que o Silinx leia'],
  [/^no (warning of .+) like '(.*)'$/s, (_, w, p) => `nenhum ${warningOf(w)} como '${p}'`],
  [/^(a|another) (warning of (?:Check Syntax|\S+)): (.*)$/s, (_, n, w, m) => `${n === 'a' ? 'um' : 'outro'} ${warningOf(w)}: ${m}`],
  [/^(\S+) cannot be read: (.*)$/s, '$1 não pode ser lido: $2'],
  [/^(\S+) has no pin in (\S+)$/, '$1 não tem pino em $2'],
  [/^(\S+) is on the pin (\S+), not (\S+)$/, '$1 está no pino $2, não no $3'],
  [/^check (\d+) \((.*?)\): a process check is a guided lab's: grading runs its own synthesis test \("kind": "synthesis"\)$/, 'verificação $1 ($2): uma verificação de processo é de um laboratório guiado: a avaliação executa o seu próprio teste de síntese ("kind": "synthesis")'],
  [/^check (\d+) \((.*?)\): "check": one of (.*)$/, 'verificação $1 ($2): "check": um de $3'],
];

/** A message of a result in `lang`: the grader's own translated, any other line as it is. */
export function messageText(message, lang = 'en') {
  if (lang !== 'pt') return message;
  const m = String(message);
  for (const [re, to] of MESSAGES_PT) if (re.test(m)) return m.replace(re, to);
  return message;
}
