// Portuguese strings of the simulation's application lines (#5223): the Console's (the Test Bench Wizard's, Set as Top
// Module's) and SSim's own (its wave configuration, its forces, its runs, its stimuli, its VCD export: web/js/isim-*.js,
// logLine's app lines), drawn in the interface's language while their messages keep their English (merged into the
// dictionary of i18n.js). The simulator's output (the design's reports, the commands' answers) is never translated. A part
// of a message that is a message of its own (an error's text) is translated too, by t(), read when a text is translated.
import { t } from './i18n.js';

// a debugger's stop's reason (#6650)
const STOP_PT = { breakpoint: 'ponto de paragem', step: 'passo', 'Run to Cursor': 'Correr até ao Cursor', Pause: 'Pausa' };
const plural = (n, one, many) => `${n} ${n === '1' ? one : many}`;

export const SIM_PT = {
  // the debugger (web/js/isim-debug.js, #6650)
  'Pause: stop at the next statement run': 'Pausa: parar na próxima instrução executada',
  'To the next statement run, into a task or a procedure': 'Até à próxima instrução executada, entrando numa tarefa ou num procedimento',
  'To its process\'s next statement, a task or a procedure run through': 'Até à próxima instrução do seu processo, uma tarefa ou um procedimento corridos até ao fim',
  'Until the task or the procedure returns (in a process: until it waits)': 'Até a tarefa ou o procedimento retornar (num processo: até ele esperar)',
  'Simulation has finished; use Restart.': 'A simulação terminou; use Reiniciar.',
  'Stimuli: the expected outputs filled in from the simulation': 'Estímulos: as saídas esperadas preenchidas a partir da simulação',
  'simulation has finished; the force takes effect after restart': 'a simulação terminou; o forçamento tem efeito depois de reiniciar',
  // the Test Bench Wizard's constrained-random stimulus and reference model (web/js/tbwizard-random.js, tbwizard-model.js, #8689)
  'Constrained random (constraints and sequences, from a seed)': 'Aleatório com restrições (restrições e sequências, a partir de uma semente)',
  'Constraints as SystemVerilog writes them: every vector meets them. The same seed, the same vectors.': 'Restrições como em SystemVerilog: todos os vetores as cumprem. A mesma semente, os mesmos vetores.',
  'Constraints:': 'Restrições:',
  'Sequences (one per line, name count: constraints):': 'Sequências (uma por linha, nome número: restrições):',
  'New Seed': 'Nova Semente',
  'Keep as a directed test (no seed)': 'Guardar como teste dirigido (sem semente)',
  'Reference model:': 'Modelo de referência:',
  'Function:': 'Função:',
  'Latency (cycles):': 'Latência (ciclos):',
  'Fill Expected from Reference Model': 'Preencher Esperados a partir do Modelo de Referência',
  'Add a C (.c) or Python (.py) file with the model to the project first.': 'Primeiro adicione ao projeto um ficheiro C (.c) ou Python (.py) com o modelo.',
  'Running the reference model…': 'A executar o modelo de referência…',
  'Expected values filled in from the reference model.': 'Valores esperados preenchidos a partir do modelo de referência.',
  'Sequences: each line a name, a count, then : and its constraints.': 'Sequências: cada linha um nome, um número, depois : e as suas restrições.',
  // a test bench's Simulation Properties (web/js/sim-properties.js, #8695)
  '$random and $urandom draw from it; empty: none.': '$random e $urandom tiram dela; vazio: nenhuma.',
  'Simulation Properties: no random seed.': 'Propriedades da Simulação: sem semente aleatória.',
  // its plusargs (#9118)
  'Plusargs:': 'Argumentos plus:',
  '$test$plusargs and $value$plusargs read them: +UVM_TESTNAME=my_test; empty: none.': '$test$plusargs e $value$plusargs leem-nos: +UVM_TESTNAME=my_test; vazio: nenhum.',
  'Simulation Properties: no plusargs.': 'Propriedades da Simulação: sem plusargs.',
  // the Test Bench Wizard's handshake (web/js/tbwizard-handshake.js, #8696)
  'Handshake (each vector a transaction):': 'Handshake (cada vetor uma transação):',
  'Timeout (cycles):': 'Tempo limite (ciclos):',
  "Transactions: each vector's inputs set and the start raised, the done waited for, the outputs read then (an output with a valid port of its own when that port says so).":
    'Transações: as entradas de cada vetor definidas e o início ativado, o fim esperado, as saídas lidas então (uma saída com porto de validade próprio quando esse porto o indica).',
  'The timeout must be 1 to 1000000 cycles.': 'O tempo limite deve ser de 1 a 1000000 ciclos.',
  // the verification plan and its regression (web/js/verification-plan-ui.js, web/js/regression-run.js, #8704)
  'Verification Plan…': 'Plano de Verificação…',
  'Verification Plan': 'Plano de Verificação',
  'Run Regression': 'Executar Regressão',
  'Save and Run Regression': 'Guardar e Executar Regressão',
  'Add Plan Item': 'Adicionar Item do Plano',
  'Edit Plan Item': 'Editar Item do Plano',
  'Test bench:': 'Bancada de teste:',
  'Seeds:': 'Sementes:',
  'Time (ns):': 'Tempo (ns):',
  'End message:': 'Mensagem de fim:',
  'Proof:': 'Prova:',
  'Reference:': 'Referência:',
  'Depth (cycles):': 'Profundidade (ciclos):',
  'What is checked:': 'O que é verificado:',
  'What is checked': 'O que é verificado',
  'Method:': 'Método:',
  'Method': 'Método',
  '(until it ends)': '(até terminar)', '(not said)': '(não indicado)',
  'Add…': 'Adicionar…',
  'Edit…': 'Editar…',
  'Directed': 'Dirigido',
  'Random': 'Aleatório',
  'Formal': 'Formal',
  'Equivalence with a reference': 'Equivalência com uma referência',
  'Its assertions': 'As suas asserções',
  'A property of its drawing': 'Uma propriedade do seu desenho',
  'Outputs never 1 together': 'Saídas nunca a 1 em simultâneo',
  'Last regression': 'Última regressão',
  'Done': 'Feito',
  'Not done': 'Por fazer',
  'Not run': 'Não executado',
  'No regression run yet.': 'Ainda não foi executada nenhuma regressão.',
  // the escapes (web/js/verification-escapes-ui.js, #8704)
  'Escapes (bugs found late, each kept by a test)': 'Escapes (erros encontrados tarde, cada um guardado por um teste)',
  'Add Escape…': 'Adicionar Escape…',
  'Add Escape': 'Adicionar Escape',
  'Edit Escape': 'Editar Escape',
  'What was seen:': 'O que foi visto:',
  'What was seen': 'O que foi visto',
  'Found:': 'Encontrado:',
  'Found': 'Encontrado',
  'Date:': 'Data:',
  'Cause:': 'Causa:',
  'On the board': 'Na placa',
  'By a teacher': 'Por um professor',
  'By a student': 'Por um aluno',
  'Someone else': 'Outra pessoa',
  'Kept': 'Guardado',
  'Back': 'Voltou',
  // Mutation Check… (web/js/mutation-run.js, #8707)
  'Mutation Check…': 'Verificação por Mutação…',
  'Mutation Check': 'Verificação por Mutação',
  'Mutants, at most:': 'Mutantes, no máximo:',
  'Least mutation score (%):': 'Pontuação de mutação mínima (%):',
  'Started : "Mutation Check".': 'Iniciado : "Verificação por Mutação".',
  'Run': 'Executar',
  'Mutation Check: the design has no module to mutate': 'Verificação por Mutação: o projeto não tem nenhum módulo para mutar',
  'Each mutant is a small change to the module (an operator, a constant, a condition, a state\'s transition); the bench is run on each, and a mutant it still passes on is one it does not check.': 'Cada mutante é uma pequena alteração ao módulo (um operador, uma constante, uma condição, a transição de um estado); a bancada de teste é executada em cada um, e um mutante em que ela ainda passa é um que ela não verifica.',
  'Started : "Run Regression".': 'Iniciado : "Executar Regressão".',
  'Process "Run Regression" failed: fix the verification plan first (Verification Plan…)': 'O processo "Executar Regressão" falhou: corrija primeiro o plano de verificação (Plano de Verificação…)',
};

export const SIM_PT_PATTERNS = [
  // the Test Bench Wizard's line (web/js/tbwizard.js)
  [/^Test Bench Wizard: created the test bench skeleton (\S+) for '(.+)' \(selected in the Simulation tab\): write the stimulus, then click (\S+) there to simulate it\.$/,
    "Assistente de Bancada de Teste: criou o esqueleto da bancada de teste $1 para '$2' (selecionada no separador Simulação): escreva os estímulos e depois clique em $3 aí para a simular."],
  [/^Test Bench Wizard: created (?:the test bench (\S+)|(\S+)) \((\d+) vector\(s\)\) for '(.+)' \(selected in the Simulation tab\)\. Click (\S+) there \(or Simulate in its menu\) to simulate it and check the design\.$/,
    (m, name, path, n, uut, tb) => `Assistente de Bancada de Teste: criou ${name ? `a bancada de teste ${name}` : path} (${n} vetor(es)) para '${uut}' (selecionada no separador Simulação). Clique em ${tb} aí (ou em Simular no seu menu) para a simular e verificar o projeto.`],
  // the Test Bench Wizard's constrained-random and reference model lines (#8689)
  // the Test Bench Wizard's summary: its handshake (#8696)
  [/^Handshake: (\S+) raised, (\S+) waited for \(at most (\d+) cycle\(s\)\), the outputs read then$/, 'Handshake: $1 ativado, $2 esperado (no máximo $3 ciclo(s)), as saídas lidas então'],
  [/^Test Bench Wizard: constrained-random vectors of seed (\d+); the same seed gives the same vectors\.$/,
    'Assistente de Bancada de Teste: vetores aleatórios com restrições da semente $1; a mesma semente dá os mesmos vetores.'],
  [/^Simulation Properties: random seed (\d+)\.$/, 'Propriedades da Simulação: semente aleatória $1.'],
  [/^Simulation Properties: plusargs (.+)\.$/, 'Propriedades da Simulação: plusargs $1.'],
  // the Verification Plan dialog (#8704)
  [/^Last regression: (\d+) passed, (\d+) failed, (\d+) did not finish, (\d+) did not run\.$/, 'Última regressão: $1 passaram, $2 falharam, $3 não terminaram, $4 não foram executadas.'],
  [/^Verification plan saved: (\d+) item\(s\) \(verification\.json\)\.$/, 'Plano de verificação guardado: $1 item(ns) (verification.json).'],
  [/^Verification plan saved: (\d+) item\(s\), (\d+) escape\(s\) \(verification\.json\)\.$/, 'Plano de verificação guardado: $1 item(ns), $2 escape(s) (verification.json).'],
  // Set as Top Module's line (web/js/design.js setTop)
  [/^Top-level simulation module set to '(.+)'\.$/, "Módulo de topo da simulação definido como '$1'."],
  [/^Top-level module set to '(.+)'\.$/, "Módulo de topo definido como '$1'."],
  // the wave configuration (web/js/isim-wcfg.js)
  [/^Wave configuration saved to (\S+)$/, 'Configuração de formas de onda guardada em $1'],
  [/^Wave configuration (.+) loaded: (\d+) signals?, (\d+) markers?$/, (m, f, n, k) => `Configuração de formas de onda ${f === 'the wave configuration' ? '' : `${f} `}carregada: ${plural(n, 'sinal', 'sinais')}, ${plural(k, 'marcador', 'marcadores')}`],
  [/^(\S+) is not a signal of this design: not shown$/, '$1 não é um sinal deste projeto: não mostrado'],
  [/^the wave configuration was not (saved|loaded): ([\s\S]*)$/, (m, w, e) => `a configuração de formas de onda não foi ${w === 'saved' ? 'guardada' : 'carregada'}: ${t(e)}`],
  // the forces (web/js/isim-api.js, isim-forces.js)
  [/^(\d+) force\(s\) re-applied\.$/, '$1 forçamento(s) aplicado(s) de novo.'],
  [/^Force removed from (\S+)$/, 'Forçamento removido de $1'],
  // the runs (web/js/isim-run.js)
  [/^Command '(.+)' cancelled \(Break\)$/, "Comando '$1' cancelado (Parar)"],
  [/^Simulation has already finished \((.+)\); use Restart to run again\.$/, 'A simulação já terminou ($1); use Reiniciar para a executar de novo.'],
  [/^internal simulator error: ([\s\S]*)$/, (m, e) => `erro interno do simulador: ${t(e)}`],
  [/^Simulation interrupted \(Break\) at (.+)$/, 'Simulação interrompida (Parar) em $1'],
  [/^Simulation stopped: no more events scheduled \(time (.+)\)$/, 'Simulação parada: não há mais eventos agendados (tempo $1)'],
  [/^Run All stopped at the (.+) limit \(time (.+)\)$/, 'Executar Tudo parado no limite de $1 (tempo $2)'],
  [/^Stepped to (.+)$/, 'Avançou para $1'],
  // (the waves' recording limit and Previous / Next Transition's refusals, the console's, #8941)
  [/^Waveform recording limit reached at (.+): the waves after it are not recorded$/, 'Limite de gravação das formas de onda atingido em $1: as formas de onda depois dele não são gravadas'],
  [/^Previous \/ Next Transition: select a signal in the wave window first$/, 'Transição Anterior / Seguinte: selecione primeiro um sinal na janela de formas de onda'],
  [/^Previous \/ Next Transition: no (later|earlier) transition of the selected signals$/, (m, w) => `Transição Anterior / Seguinte: não há transição ${w === 'later' ? 'seguinte' : 'anterior'} dos sinais selecionados`],
  // the debugger's stops and warnings (web/js/isim-debug.js, packages/silinx-hdl/src/sim-debug.js, #6650)
  [/^(\S+) stopped at (\S+) \((breakpoint|step|Run to Cursor|Pause)\), at (.+), delta (\d+)$/, (m, p, at, why, time, d) => `${p} parado em ${at} (${STOP_PT[why]}), aos ${time}, delta ${d}`],
  [/^Variables: (.+)\.$/, 'Variáveis: $1.'],
  [/^Stopped at (\S+)$/, 'Parado em $1'],
  // SSim's status line's fields (web/js/isim-status.js, #8953)
  [/^Finished$/, 'Terminada'],
  [/^Stopped with an error$/, 'Parada com um erro'],
  [/^Marker: (.+?)   Δ = (.+)$/, 'Marcador: $1   Δ = $2'],
  [/^(\S+): no statement at this line or after it, the breakpoint left out$/, '$1: nenhuma instrução nesta linha nem depois dela, o ponto de paragem ignorado'],
  [/^(\S+): the breakpoint is in no file of the simulation$/, '$1: o ponto de paragem não está em nenhum ficheiro da simulação'],
  [/^invalid run time '(.*)'$/, "tempo de execução inválido '$1'"],
  // the stimuli (web/js/isim-stimuli.js)
  [/^Stimuli: (\d+) cycles, the expected outputs match$/, 'Estímulos: $1 ciclos, as saídas esperadas coincidem'],
  [/^Stimuli: (\d+) mismatch\(es\) of the expected outputs$/, 'Estímulos: $1 diferença(s) nas saídas esperadas'],
  [/^(\S+) at cycle (\d+) \((.+)\): expected (\S+), got (\S+)$/, '$1 no ciclo $2 ($3): esperado $4, obtido $5'],
  // the tips of the Simulation tab's marks (core/sim-status.js simTip, #11307)
  [/^Done: finished at (.+), no errors$/, 'Feito: terminou aos $1, sem erros'],
  [/^Done: no errors up to (.+), not finished$/, 'Feito: sem erros até $1, não terminou'],
  [/^Failed \(run to (.+)\)$/, 'Falhou (correu até $1)'],
  [/^Failed: it did not start$/, 'Falhou: não arrancou'],
  [/^Out of date: (.+) changed since its last run$/, 'Desatualizado: $1 mudou desde a última execução'],
  // the VCD export (web/js/isim-api.js)
  [/^Waveform exported to (\S+) \(([\d.]+) KB\)$/, 'Formas de onda exportadas para $1 ($2 KB)'],
  [/^VCD export failed: ([\s\S]*)$/, (m, e) => `a exportação VCD falhou: ${t(e)}`],
];
