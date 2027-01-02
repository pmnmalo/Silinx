// Check for a Chip's Portuguese (#11127, web/js/i18n-chip.js): every message core/chip-checks.js writes is translated, its names kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => 'pt', setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');

test('#11127 the messages of Check for a Chip in Portuguese', async () => {
  await lateDictionaries;
  const start = (n, why) => `Register <${n}> has a known value at the start of the simulation, and an unknown one on a chip: ${why}`;
  for (const [en, pt] of [
    ['Check for a Chip', 'Verificar para um Chip'],
    [start('a.b', 'the design has no reset input that sets it in 40 clock cycles.'), 'O registo <a.b> tem um valor conhecido no início da simulação e um valor desconhecido num chip: o circuito não tem uma entrada de reset que o inicialize em 40 ciclos de relógio.'],
    [start('a.b', 'the reset btn(0) does not set it in 40 clock cycles.'), 'O registo <a.b> tem um valor conhecido no início da simulação e um valor desconhecido num chip: o reset btn(0) não o inicializa em 40 ciclos de relógio.'],
    // (an output that hides registers, #11229)
    ['Output <q> has a known value in the simulation, and an unknown one on a chip: it depends on a register with no known value (a), and the design has no reset input that sets it in 40 clock cycles.', 'A saída <q> tem um valor conhecido na simulação e um valor desconhecido num chip: depende de um registo sem valor conhecido (a), e o circuito não tem uma entrada de reset que o inicialize em 40 ciclos de relógio.'],
    ['Output <q> has a known value in the simulation, and an unknown one on a chip: it depends on 6 registers with no known value (a, b, c, d and 2 more), and the reset rst does not set it in 40 clock cycles.', 'A saída <q> tem um valor conhecido na simulação e um valor desconhecido num chip: depende de 6 registos sem valor conhecido (a, b, c, d e mais 2), e o reset rst não o inicializa em 40 ciclos de relógio.'],
    ['Register <boot> makes the reset of 6 registers (a, b, c, d and 2 more) by counting from its initial value, which a chip does not have: reset them from an input.', 'O registo <boot> faz o reset de 6 registos (a, b, c, d e mais 2) contando a partir do seu valor inicial, que um chip não tem: faça-lhes o reset a partir de uma entrada.'],
    ['Register <boot> makes the reset of a register (c) by counting from its initial value, which a chip does not have: reset them from an input.', 'O registo <boot> faz o reset de um registo (c) contando a partir do seu valor inicial, que um chip não tem: faça-lhes o reset a partir de uma entrada.'],
    ['Memory <m> is written and has first contents, which a chip loses: make it a constant, or have the design write them after its reset.', 'A memória <m> é escrita e tem conteúdo inicial, que um chip perde: torne-a uma constante, ou faça o circuito escrevê-lo depois do reset.'],
    ['Memory <m> (16 x 8) becomes 128 flip-flops on a chip, about 4900 um2 on SKY130.', 'A memória <m> (16 x 8) passa a 128 flip-flops num chip, cerca de 4900 um2 em SKY130.'],
    ['The design\'s written memories hold 16384 bits, all flip-flops on a chip: at most 8192.', 'As memórias escritas do circuito têm 16384 bits, todos flip-flops num chip: no máximo 8192.'],
    ['Instance <b>: <BUFG> is a part of an FPGA; a chip has none. Describe what it does in the design\'s own HDL.', 'Instância <b>: <BUFG> é um componente de uma FPGA; um chip não o tem. Descreva o que faz no HDL do próprio circuito.'],
    ['Instance <b>: the module <ip> has no description to make a chip of.', 'Instância <b>: o módulo <ip> não tem uma descrição a partir da qual fazer um chip.'],
    ['Register <q> is loaded asynchronously with a value that is not constant: no cell of the chip does it. Load it on the clock edge.', 'O registo <q> é carregado assincronamente com um valor que não é constante: nenhuma célula do chip o faz. Carregue-o no flanco do relógio.'],
    ['Signal <q> is a latch: LibreLane stops at one unless the project says it is meant.', 'O sinal <q> é uma latch: o LibreLane para numa, a não ser que o projeto diga que é intencional.'],
    ['Signal <p> is three-state: it takes three-state cells, and Tiny Tapeout\'s bidirectional pins need an output enable (uio_oe) in place of it.', 'O sinal <p> é de três estados: usa células de três estados, e os pinos bidirecionais do Tiny Tapeout precisam, em vez dele, de um sinal de ativação da saída (uio_oe).'],
    ['Signal <c> is a clock made by logic: the chip\'s timing is checked for the clocks that come from a pin.', 'O sinal <c> é um relógio feito por lógica: os tempos do chip são verificados para os relógios que vêm de um pino.'],
    ['Output <z> has no driver.', 'A saída <z> não tem nenhuma fonte.'],
    ['Output <w> has no driver for 2 of its 4 bits.', 'A saída <w> não tem fonte em 2 dos seus 4 bits.'],
    ['Whether the reset sets every register was not checked: it takes too long.', 'Não se verificou se o reset inicializa todos os registos: demora demasiado.'],
    ['Process "Check for a Chip" failed: the reset was not checked to the end, so the design is neither accepted nor refused', 'Processo "Verificar para um Chip" falhou: o reset não foi verificado até ao fim, por isso o circuito não é aceite nem recusado'],
    ['The reset is rst_n, active low.', 'O reset é rst_n, ativo a 0.'],
    ['No reset was looked for: no register was seen to need its initial value; one with none is unknown in the simulation too.', 'Não se procurou um reset: não se viu nenhum registo que precise do seu valor inicial; um que não o tenha é desconhecido também na simulação.'],
    [start('a.b', 'the resets rst_a, rst_b do not set it in 40 clock cycles.'), 'O registo <a.b> tem um valor conhecido no início da simulação e um valor desconhecido num chip: os resets rst_a, rst_b não o inicializam em 40 ciclos de relógio.'],
    ['The design has 2 resets: rst_a, active high, sets a, b, c, d and 2 more; b[1], active low, sets e. Hold both at power-up; Tiny Tapeout has one reset pin.', 'O circuito tem 2 resets: rst_a, ativo a 1, inicializa a, b, c, d e mais 2; b[1], ativo a 0, inicializa e. Mantenha ambos ativos ao ligar; o Tiny Tapeout tem um só pino de reset.'],
    ['The design has 3 resets: r1, active high, sets a; r2, active high, sets b; r3, active high, sets c. Hold them all at power-up; Tiny Tapeout has one reset pin.', 'O circuito tem 3 resets: r1, ativo a 1, inicializa a; r2, ativo a 1, inicializa b; r3, ativo a 1, inicializa c. Mantenha todos ativos ao ligar; o Tiny Tapeout tem um só pino de reset.'],
    ['"m.v" Line 2: a 16 x 16 multiplier, about 8600 um2 on SKY130.', '"m.v" Linha 2: um multiplicador de 16 x 16, cerca de 8600 um2 em SKY130.'],
    // (Export Project's LibreLane project, #11128)
    ['The clock period is a number of ns from 1 to 10000, of 3 decimal places at most', 'O período do relógio é um número de ns de 1 a 10000, com 3 casas decimais no máximo'],
    ['Exported cnt-librelane.zip: LibreLane project of cnt (3 KB).', 'Exportado cnt-librelane.zip: projeto LibreLane de cnt (3 KB).'],
    ['Exported cnt-tinytapeout.zip: Tiny Tapeout project of cnt (9 KB), reset not checked.', 'Exportado cnt-tinytapeout.zip: projeto Tiny Tapeout de cnt (9 KB), reset não verificado.'],
    ['Check for a Chip did not check the reset of cnt to the end: it takes too long.', 'Verificar para um Chip não verificou o reset de cnt até ao fim: demora demasiado.'],
    ['Reset Not Checked', 'Reset não verificado'], ['Export, Not Checked', 'Exportar, não verificado'],
    ['LibreLane ends with an error (setup violations) when the design does not meet the 12.5 ns period: give CLOCK_PERIOD a longer one in config.json.', 'O LibreLane termina com um erro (setup violations) quando o circuito não cumpre o período de 12.5 ns: dê a CLOCK_PERIOD um maior no config.json.'],
    ['The module\'s name, <a/../b>, goes into the files and the commands of a project for a chip: give it one of letters, digits and _ alone, not starting with a digit.', 'O nome do módulo, <a/../b>, vai para os ficheiros e os comandos de um projeto para um chip: dê-lhe um só com letras, algarismos e _, que não comece por um algarismo.'],
    ['The clock\'s name, <c}];x>, goes into the files and the commands of a project for a chip: give it one of letters, digits and _ alone, not starting with a digit.', 'O nome do relógio, <c}];x>, vai para os ficheiros e os comandos de um projeto para um chip: dê-lhe um só com letras, algarismos e _, que não comece por um algarismo.'],
    ['The design has 2 clocks: ca, cb. Its project for a chip is made for one.', 'O circuito tem 2 relógios: ca, cb. O seu projeto para um chip é feito para um só.'],
    ['The design\'s clock is a bit of <c>: its project for a chip takes a clock input of one bit.', 'O relógio do circuito é um bit de <c>: o seu projeto para um chip precisa de uma entrada de relógio de um bit.'],
    // (its Tiny Tapeout project, #11129)
    ['Exported cnt-tinytapeout.zip: Tiny Tapeout project of cnt (9 KB).', 'Exportado cnt-tinytapeout.zip: projeto Tiny Tapeout de cnt (9 KB).'],
    ['"src/a.vhd" Line 6: the file names a licence of its own (LGPL-2.1): the project has no LICENSE file. Tiny Tapeout asks for terms compatible with Apache-2.0; whether they are is for you to find out.', '"src/a.vhd" Linha 6: o ficheiro indica uma licença própria (LGPL-2.1): o projeto não tem um ficheiro LICENSE. O Tiny Tapeout pede termos compatíveis com a Apache-2.0; cabe-lhe saber se o são.'],
    ['d[0] and btn(1) are both on ui[1].', 'd[0] e btn(1) estão ambos em ui[1].'],
    ['The design has 2 input bits and 20 output bits besides its clock and its reset: Tiny Tapeout has 8 input pins, 8 output pins and 8 of either.', 'O circuito tem 2 bits de entrada e 20 bits de saída além do relógio e do reset: o Tiny Tapeout tem 8 pinos de entrada, 8 de saída e 8 de qualquer dos dois.'],
    ['Port <p> is of both directions: a Tiny Tapeout pin takes an input, an output and its enable apart.', 'O porto <p> é dos dois sentidos: um pino do Tiny Tapeout recebe à parte uma entrada, uma saída e a ativação desta.'],
    ['Output <y> is three-state: a Tiny Tapeout output pin is always driven.', 'A saída <y> é de três estados: um pino de saída do Tiny Tapeout está sempre ativo.'],
    ['Port <reset> looks like a reset active low: at that level it sets registers that it does not set at the other. Look in the source.', 'O porto <reset> parece um reset ativo a 0: nesse nível inicializa registos que no outro não inicializa. Veja no código.'],
    ['Port <rst> is taken as a reset active high, which the design does not show. If it is active low, put it on rst_n; if it is no reset, on another pin. Connected wrongly, the design stays in reset for ever.', 'O porto <rst> é tomado como um reset ativo a 1, o que o circuito não mostra. Se for ativo a 0, ponha-o em rst_n; se não for um reset, noutro pino. Mal ligado, o circuito fica em reset para sempre.'],
    ['Choose the pin of reset: in the design it looks like a reset active low, and its name suggests active high. Look in the source: active low, it goes on rst_n; active high, on rst_n, inverted. Connected wrongly, the design stays in reset for ever.', 'Escolha o pino de reset: no circuito parece um reset ativo a 0, e o nome sugere ativo a 1. Veja no código: ativo a 0, fica em rst_n; ativo a 1, em rst_n, invertido. Mal ligado, o circuito fica em reset para sempre.'],
    ['Choose the pin of reset: in the design it looks like a reset active low, and more registers are set with it active high. Look in the source: active low, it goes on rst_n; active high, on rst_n, inverted. Connected wrongly, the design stays in reset for ever.', 'Escolha o pino de reset: no circuito parece um reset ativo a 0, e inicializa mais registos ativo a 1. Veja no código: ativo a 0, fica em rst_n; ativo a 1, em rst_n, invertido. Mal ligado, o circuito fica em reset para sempre.'],
    ['rst_n (level not shown)', 'rst_n (nível não mostrado)'], ['rst_n, inverted (level not shown)', 'rst_n, invertido (nível não mostrado)'],
    ['Port <reset> is taken as a reset active high, but in the design it looks like the other level. If it is active low, put it on rst_n; if it is no reset, on another pin. Connected wrongly, the design stays in reset for ever.', 'O porto <reset> é tomado como um reset ativo a 1, mas no circuito parece o outro nível. Se for ativo a 0, ponha-o em rst_n; se não for um reset, noutro pino. Mal ligado, o circuito fica em reset para sempre.'],
    ['Port <reset> is taken as a reset active high, but more registers are set with it active low. If it is active low, put it on rst_n; if it is no reset, on another pin. Connected wrongly, the design stays in reset for ever.', 'O porto <reset> é tomado como um reset ativo a 1, mas inicializa mais registos ativo a 0. Se for ativo a 0, ponha-o em rst_n; se não for um reset, noutro pino. Mal ligado, o circuito fica em reset para sempre.'],
    ['The reset is taken to be rst, active low, but in the design it looks active high: look for it in the source.', 'Toma-se rst como o reset, ativo a 0, mas no circuito parece ativo a 1: procure-o no código.'],
    ['The reset is taken to be a[3], active high, which the design does not show: look for it in the source.', 'Toma-se a[3] como o reset, ativo a 1, o que o circuito não mostra: procure-o no código.'],
    ['Tiny Tapeout keeps the names that begin with tt_um_wokwi_ for itself.', 'O Tiny Tapeout reserva para si os nomes que começam por tt_um_wokwi_.'],
    ['Give the project\'s title.', 'Dê o título do projeto.'], ['Tiny Tapeout Project', 'Projeto Tiny Tapeout'],
    ['Clock period (ns):', 'Período do relógio (ns):'], ['Top module:', 'Módulo de topo:'], ['Process:', 'Processo:'],
  ]) assert.equal(t(en), pt);
});
