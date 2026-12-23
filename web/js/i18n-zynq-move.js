// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Portuguese of a function moved into the PL and back (#9246): core/zynq-pl-move.js's lines and refusals,
// core/zynq-partition.js's, each with its file and line, and web/js/zynq-move-ui.js's. A C error's own text, the compiler's,
// stays in English, as Check Syntax says it. Merged into web/js/i18n.js after start-up (its lateDictionaries).
import { t } from './i18n.js';

const KINDS = { 'a pointer': 'um ponteiro', 'an array': 'um array' };
const kind = (k) => KINDS[k] ?? k.replace(/^a /, 'um ');

export const ZYNQ_MOVE_PT = {
  'Move Function to the PL': 'Mover Função para a PL', 'Move Function Back to the PS': 'Mover Função de Volta para o PS', 'Move Function': 'Mover Função',
  "the project has no device with a processing system (a Zynq board's: the Zybo Z7, the Arty Z7)": 'o projeto não tem nenhum dispositivo com sistema de processamento (de uma placa Zynq: a Zybo Z7, a Arty Z7)',
};
export const ZYNQ_MOVE_PT_PATTERNS = [
  [/^([A-Za-z]\w*): (\w+) moved into the PL: its C in (\S+), for Silinx HLS; in (\S+), a driver of its registers at (0x[\dA-F]+)$/,
    '$1: $2 movida para a PL: o seu C em $3, para o Silinx HLS; em $4, um driver dos seus registos em $5'],
  [/^([A-Za-z]\w*): (\w+) moved back into the PS: its C in (\S+), as (\S+) had it; (\S+) sent to the trash$/, '$1: $2 movida de volta para o PS: o seu C em $3, como estava em $4; $5 enviado para o lixo'],
  [/^the project has no bench \((\S+)\): no device whose program's function to move$/, 'o projeto não tem bancada ($1): nenhum dispositivo com um programa de que mover uma função'],
  [/^no device '(.+)' with a processing system on the bench \((.+)\)$/, "nenhum dispositivo '$1' com sistema de processamento na bancada ($2)"],
  [/^the bench has (\d+) devices with a processing system \((.+)\): name one$/, 'a bancada tem $1 dispositivos com sistema de processamento ($2): indique um'],
  [/^(\S+) is no C file of ([A-Za-z]\w*)'s PS program \((.+)\)$/, '$1 não é um ficheiro C do programa do PS de $2 ($3)'],
  [/^(\S+): (\w+) is in the PL already$/, '$1: $2 já está na PL'],
  [/^(\S+): (\w+) is in the PS: nothing to move back$/, '$1: $2 está no PS: nada a mover de volta'],
  [/^no function (\w+) in ([A-Za-z]\w*)'s PS program \((.+)\)$/, 'nenhuma função $1 no programa do PS de $2 ($3)'],
  [/^the function (\w+) in the PL makes a module (\w+), which the project has already( \(\S+\))?: rename one of them$/, 'a função $1 na PL faz um módulo $2, que o projeto já tem$3: mude o nome a um deles'],
  [/^([A-Za-z]\w*): its program's function (\w+) is in the PL \((\S+)\): one function a device, for now; move it back first$/,
    '$1: a função $2 do seu programa está na PL ($3): uma função por dispositivo, por agora; mova-a primeiro de volta'],
  [/^(\S+) is in the project already: the function's HLS source would be written there$/, '$1 já está no projeto: a fonte HLS da função seria escrita aí'],
  [/^([A-Za-z]\w*): no HLS source (\S+) in the project: (\w+)'s C is there, not in (\S+)$/, '$1: não há nenhuma fonte HLS $2 no projeto: o C de $3 está nela, não em $4'],
  [/^(\S+):(\d+): no function on this line: choose it on the function to move$/, '$1:$2: nenhuma função nesta linha: escolha-o na função a mover'],
  // (the program's file and line, then why the function stays: core/zynq-partition.js)
  [/^(\S+\/ps\/\S+\.c):(\d+): ([\s\S]+)$/i, (m, f, n, e) => `${f}:${n}: ${t(e)}`],
  [/^main is the program itself: it stays in the PS$/, 'main é o próprio programa: fica no PS'],
  [/^no function (\w+) is defined in (\S+)$/, 'nenhuma função $1 está definida em $2'],
  [/^(\w+) is in the PL already$/, '$1 já está na PL'],
  [/^(\w+) is defined inside an #if: write it outside to move it$/, '$1 está definida dentro de um #if: escreva-a fora dele para a mover'],
  [/^'(\w+)' is defined inside an #if: write it outside to move the function that uses it$/, "'$1' está definido dentro de um #if: escreva-o fora dele para mover a função que o usa"],
  [/^the macro '(\w+)' is defined more than once: the function that uses it cannot be moved$/, "a macro '$1' está definida mais de uma vez: a função que a usa não pode ser movida"],
  [/^(\w+) defines a macro in its body: write it before the function to move it$/, '$1 define uma macro no seu corpo: escreva-a antes da função para a mover'],
  [/^(\w+) uses long, 32 bits on the Cortex-A9 and 64 in Silinx HLS: write int32_t or int64_t \(a constant's L: LL\)$/, '$1 usa long, 32 bits no Cortex-A9 e 64 no Silinx HLS: escreva int32_t ou int64_t (o L de uma constante: LL)'],
  [/^(\w+) uses plain char, unsigned on the Cortex-A9 and signed in Silinx HLS: write int8_t or uint8_t$/, '$1 usa char simples, sem sinal no Cortex-A9 e com sinal no Silinx HLS: escreva int8_t ou uint8_t'],
  [/^(\w+) uses size_t, sizeof or a type as wide as an address, not the same on the Cortex-A9 and in Silinx HLS$/, '$1 usa size_t, sizeof ou um tipo da largura de um endereço, que não é a mesma no Cortex-A9 e no Silinx HLS'],
  [/^(\w+) uses an enum type, whose size is the compiler's choice on the Cortex-A9 and 32 bits in Silinx HLS: write int32_t \(the enum's constants may be used\)$/,
    '$1 usa um tipo enum, cujo tamanho é escolhido pelo compilador no Cortex-A9 e é de 32 bits no Silinx HLS: escreva int32_t (as constantes do enum podem ser usadas)'],
  [/^(\w+) uses a struct or a union: only integers are moved$/, '$1 usa uma struct ou uma union: só se movem inteiros'],
  [/^(\w+) has an argument with no name$/, '$1 tem um argumento sem nome'],
  [/^(\w+) takes '(\w+)', (.+): only integers of 8 to 64 bits by value are moved$/, (m, f, p, k) => `${f} recebe '${p}', ${kind(k)}: só se movem inteiros de 8 a 64 bits por valor`],
  [/^(\w+) returns (.+): only an integer of 8 to 64 bits, or void$/, (m, f, k) => `${f} devolve ${kind(k)}: só um inteiro de 8 a 64 bits, ou void`],
  [/^(\w+) calls (a function|\w+): a function moved to the PL calls no other$/, (m, f, g) => `${f} chama ${g === 'a function' ? 'uma função' : g}: uma função movida para a PL não chama nenhuma outra`],
  [/^(\w+) reads or writes an address \(a pointer, a memory-mapped register\), which the PL does not reach$/, '$1 lê ou escreve num endereço (um ponteiro, um registo mapeado em memória), a que a PL não chega'],
  [/^(\w+) uses a pointer: the PL does not reach the program's memory$/, '$1 usa um ponteiro: a PL não chega à memória do programa'],
  [/^(\w+) uses (\w+): only integers are moved$/, '$1 usa $2: só se movem inteiros'],
  [/^(\w+) has a static variable, '(\w+)': its value would stay in the PL$/, "$1 tem uma variável estática, '$2': o seu valor ficaria na PL"],
  [/^(\w+) uses the global variable '(\w+)', in the program's memory$/, "$1 usa a variável global '$2', na memória do programa"],
  [/^(\S+) has no driver of (\w+): it is not in the PL, or its silinx:pl comments were changed$/, '$1 não tem nenhum driver de $2: não está na PL, ou os seus comentários silinx:pl foram alterados'],
  [/^the HLS source defines no function (\w+)$/, 'a fonte HLS não define nenhuma função $1'],
  [/^(\w+)'s arguments or result were changed in its HLS source: the program calls it as it was$/, 'os argumentos ou o resultado de $1 foram alterados na sua fonte HLS: o programa chama-a como era'],
  [/^the macros or types (\w+) uses are not the same in its HLS source and in (\S+): write them the same in both$/, 'as macros ou os tipos que $1 usa não são os mesmos na sua fonte HLS e em $2: escreva-os iguais em ambos'],
];
