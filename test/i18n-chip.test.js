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
    [start('a.b', 'the design has no reset input that sets it.'), 'O registo <a.b> tem um valor conhecido no início da simulação e um valor desconhecido num chip: o circuito não tem uma entrada de reset que o inicialize.'],
    [start('a.b', 'the reset btn(0) does not set it.'), 'O registo <a.b> tem um valor conhecido no início da simulação e um valor desconhecido num chip: o reset btn(0) não o inicializa.'],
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
    ['The reset is rst_n, active low.', 'O reset é rst_n, ativo a 0.'],
    ['No reset was looked for: no register was seen to need its initial value; one with none is unknown in the simulation too.', 'Não se procurou um reset: não se viu nenhum registo que precise do seu valor inicial; um que não o tenha é desconhecido também na simulação.'],
    ['Input rst_b, active low, sets a, b, c, d and 2 more: one reset input must set every register.', 'A entrada rst_b, ativa a 0, inicializa a, b, c, d e mais 2: uma só entrada de reset tem de inicializar todos os registos.'],
    ['"m.v" Line 2: a 16 x 16 multiplier, about 8600 um2 on SKY130.', '"m.v" Linha 2: um multiplicador de 16 x 16, cerca de 8600 um2 em SKY130.'],
  ]) assert.equal(t(en), pt);
});
