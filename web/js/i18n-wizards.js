// Portuguese strings of the FSM, ASM, Petri net, UCF and Boolean Algebra wizards of New Source (#2082, #2140, #2149:
// web/js/chart-wizards.js, template-page.js, ucf-wizard.js, tt-wizard.js, core/chart-templates.js; merged into the
// dictionary of i18n.js); a project's name and Replace Project (New Project's, the imports', #3538); Rename Project… (#4641).
export const WIZARDS_PT = {
  'Check for updates at start-up is off (Help menu); Help > Check for Updates… checks now.': 'A procura de atualizações no arranque está desligada (menu Ajuda); Ajuda > Procurar Atualizações… procura agora.',   // (#6274)
  // the browser edition's first run: a workspace folder offered (#4962, web/js/storage-offer.js)
  'Choose a Workspace Folder…': 'Escolher uma Pasta de Trabalho…', 'Keep in This Browser': 'Manter Neste Navegador',
  'Projects in This Browser': 'Projetos Neste Navegador', 'Move…': 'Mover…', 'Not Now': 'Agora Não',
  'Delete from This Browser': 'Apagar Deste Navegador', 'Keep Them': 'Mantê-los',
  // the back-up reminder's button (#4971, web/js/backup-reminder.js)
  'Export Project (.zip)': 'Exportar Projeto (.zip)',
  'Wizard >': 'Assistente >',   // New Source's button (#958, #2082)
  'Damaged: silinx.json cannot be read': 'Danificado: o silinx.json não pode ser lido',   // (Open Project's damaged project, #4755)
  'Read-only, saved by a newer Silinx': 'Só de leitura, guardado por um Silinx mais recente',   // (a drawing a newer Silinx saved, #4756)
  'Read-only, a project of a newer Silinx': 'Só de leitura, um projeto de um Silinx mais recente', 'Update Silinx to change it': 'Atualize o Silinx para o alterar',   // (a project a newer Silinx saved, #7190)
  // a design and simulation project (#3780: New Project's Project Mode, Design Properties' board list)

  'Design and simulation only (no FPGA)': 'Só desenho e simulação (sem FPGA)', 'Digital Logic': 'Lógica Digital', 'Check Design of the selected module': 'Verificar Projeto do módulo selecionado',
  // New Project's first page, Start with (#5041, #5754; #6906: web/js/project-kind-step.js, core/project-mode.js)
  'Start with': 'Começar com', 'Choose what the project starts with.': 'Escolha com que começa o projeto.',
  'Single device': 'Dispositivo único', 'Multi-device': 'Multidispositivo', 'Device Type:': 'Tipo de Dispositivo:', 'Example:': 'Exemplo:',
  'FPGA': 'FPGA', 'System': 'Sistema',   // (Digital Logic: above, #5133; Circuit and Board: i18n-circuit.js, i18n.js)
  'No device at start: a breadboard and its supply on its bench, where gates, flip-flops and chips are wired; schematics, truth tables and state machines, drawn and simulated.':
    'Nenhum dispositivo ao início: uma placa de ensaio e a sua alimentação na bancada, onde se ligam portas, flip-flops e circuitos integrados; esquemáticos, tabelas de verdade e máquinas de estados, desenhados e simulados.',
  'One device at start: an FPGA, an evaluation board, a processor or a processor board, with its flow, its emulator and its programming.':
    'Um dispositivo ao início: uma FPGA, uma placa de avaliação, um processador ou uma placa de processador, com o seu fluxo, o seu emulador e a sua programação.',
  'Several devices at start, linked on one bench (UART, SPI, Pmods): FPGA boards and microcontrollers, cabled, simulated as one.':
    'Vários dispositivos ao início, ligados numa bancada (UART, SPI, Pmods): placas FPGA e microcontroladores, ligados por cabos, simulados como um todo.',
  // what a change of kind does (#5041, core/project-kind.js DESIGN_ONLY_MESSAGES)
  // (the profiles, #5440: core/project-profile.js)
  'Embedded / SoC': 'Embebido / SoC',
  // Change Mode (#5755; gone since #6906: what remains of its words)
  // New Project's processor boards (#5756, web/js/processor-new.js)
  'Python Firmware:': 'Firmware Python:',
  // (Systems not in a release yet, #5202: core/build-channel.js)
  "Systems are not in this release yet: it is in the development build (the site's dev/) until it is stable.": 'Os Sistemas ainda não estão nesta versão: está na versão de desenvolvimento (a dev/ do site) até estar estável.',
  'Its board and its constraints file leave the project (the file stays on the disk); its drawings stay, their HDL and the test benches hidden, none deleted.':
    'A placa e o ficheiro de restrições saem do projeto (o ficheiro fica no disco); os desenhos ficam, o seu HDL e as bancadas de teste escondidos, nada apagado.',
  'Its HDL and the FPGA flow are shown, nothing lost: choose its board or its device.':
    'O HDL e o fluxo da FPGA passam a ver-se, nada se perde: escolha a placa ou o dispositivo.',
  'A multi-device project has no board of its own: its boards are on its bench, each FPGA with its pins, each microcontroller with its firmware.':
    'Um projeto multidispositivo não tem placa própria: as suas placas estão na sua bancada, cada FPGA com os seus pinos, cada microcontrolador com o seu firmware.',
  // a System as the top (#5402, core/system-top.js)
  'Replace Project': 'Substituir Projeto',   // (New Project's and the imports', #3538)
  // Rename Project… (#4641)
  'Rename Project…': 'Mudar o Nome do Projeto…', 'Rename Project': 'Mudar o Nome do Projeto',
  'Delete Project': 'Apagar Projeto', 'Delete Projects': 'Apagar Projetos',   // (Open Project's Delete, #5785)
  'A letter, then letters, digits, - and _. The project stays open; its folder is renamed.': 'Uma letra, depois letras, dígitos, - e _. O projeto continua aberto; a pasta muda de nome.',
  // the FSM and ASM wizards
  'FSM Wizard': 'Assistente de FSM', 'ASM Wizard': 'Assistente de ASM',
  'State machine (module) name:': 'Nome da máquina de estados (módulo):', 'ASM chart (module) name:': 'Nome do diagrama ASM (módulo):',
  'The wizard creates a state diagram with its inputs, outputs, states and transitions, ready for you to set the outputs of its states; its HDL is generated from it.':
    'O assistente cria um diagrama de estados com as entradas, as saídas, os estados e as transições, pronto para definir as saídas dos estados; o HDL é gerado a partir dele.',
  'The wizard creates an ASM chart with its inputs, outputs and state boxes, ready for you to add the decisions and the outputs; its HDL is generated from it.':
    'O assistente cria um diagrama ASM com as entradas, as saídas e as caixas de estado, pronto para acrescentar as decisões e as saídas; o HDL é gerado a partir dele.',
  'The wizard creates a state diagram with its inputs, outputs, states and transitions, ready for you to set the outputs of its states.':
    'O assistente cria um diagrama de estados com as entradas, as saídas, os estados e as transições, pronto para definir as saídas dos estados.',
  'The wizard creates an ASM chart with its inputs, outputs and state boxes, ready for you to add the decisions and the outputs.':
    'O assistente cria um diagrama ASM com as entradas, as saídas e as caixas de estado, pronto para acrescentar as decisões e as saídas.',
  'Reset (asynchronous, to the initial state):': 'Reset (assíncrono, para o estado inicial):',
  'Machine type:': 'Tipo de máquina:',
  'States and Transitions': 'Estados e Transições', 'States': 'Estados', '(initial)': '(inicial)',
  'Add State': 'Acrescentar Estado', 'Add Transition': 'Acrescentar Transição', 'Empty: always': 'Vazia: sempre', 'always': 'sempre',
  'No transitions yet: use Add Transition, or draw them in the editor.': 'Ainda sem transições: use Acrescentar Transição, ou desenhe-as no editor.',
  'The states (the first one is the initial state, after the reset), then the transitions between them: a condition over the inputs (e.g. x, !x, a && b, n == 3), empty for always; the first true one of a state is taken.':
    'Os estados (o primeiro é o estado inicial, depois do reset), e depois as transições entre eles: uma condição sobre as entradas (p. ex. x, !x, a && b, n == 3), vazia para sempre; é tomada a primeira verdadeira de cada estado.',
  'One state box per state, top to bottom: the first one is the initial state (after the reset); each one goes to the next, the last one back to the first. Add the decision boxes and the outputs in the editor.':
    'Uma caixa de estado por estado, de cima para baixo: a primeira é o estado inicial (depois do reset); cada uma vai para a seguinte, a última volta à primeira. Acrescente as caixas de decisão e as saídas no editor.',
  'Add at least one state.': 'Acrescente pelo menos um estado.',
  'A transition starts or ends at a state that is not in the list.': 'Uma transição começa ou acaba num estado que não está na lista.',
  // the Boolean Algebra Wizard (#2140, web/js/tt-wizard.js)
  'Boolean Algebra Wizard': 'Assistente de Álgebra Booleana', 'Outputs: at least one.': 'Saídas: pelo menos uma.',
  // the templates of the FSM, ASM and Petri net wizards (#2149, web/js/template-page.js, core/chart-templates.js)
  'Template': 'Modelo', 'Template:': 'Modelo:', 'Start from a template: it fills in the next pages, where you can still change everything.':
    'Comece por um modelo: ele preenche as páginas seguintes, onde ainda pode mudar tudo.',
  'Empty': 'Vazio', 'Counter': 'Contador', 'Up/down counter': 'Contador crescente/decrescente', 'Counter with enable': 'Contador com enable',
  'Ring counter': 'Contador em anel', 'Johnson counter': 'Contador Johnson', 'Sequence detector': 'Detetor de sequência', 'Traffic light': 'Semáforo de trânsito',
  'Start/done controller': 'Controlador start/done', 'Request/acknowledge handshake': 'Handshake pedido/confirmação',
  'Cycle of N places': 'Ciclo de N lugares', 'Producer/consumer': 'Produtor/consumidor', 'Mutual exclusion': 'Exclusão mútua', 'Fork/join': 'Fork/join',
  'Semaphore': 'Semáforo',
  // the Schematic Wizard's (#2180, core/chart-templates.js SCH_TEMPLATES, core/sch-templates.js)
  'Register': 'Registo', 'Shift register': 'Registo de deslocamento', 'Modulo-N counter': 'Contador módulo N', 'Clock divider (tick)': 'Divisor de relógio (tick)', 'PWM': 'PWM',
  'Edge detector': 'Detetor de flanco', 'Synchroniser and debouncer': 'Sincronizador e debouncer', 'Adder-subtractor': 'Somador-subtrator', 'Accumulator': 'Acumulador',
  'Multiplexed 7-segment display': 'Display de 7 segmentos multiplexado', 'Full adder (gates)': 'Somador completo (portas)',
  'Width (bits):': 'Largura (bits):', 'Clock enable:': 'Enable do relógio:', 'Reset:': 'Reset:', 'Direction:': 'Sentido:', 'Modulus (N):': 'Módulo (N):', 'Divide by (N):': 'Dividir por (N):', 'Edge:': 'Flanco:', 'rising': 'ascendente', 'falling': 'descendente', 'both': 'ambos',
  'Clocks between samples (N):': 'Relógios entre amostras (N):', 'Digits:': 'Dígitos:', 'Clocks per digit (N):': 'Relógios por dígito (N):', '2': '2', '4': '4', 'yes': 'sim', 'no': 'não', 'up': 'crescente', 'down': 'decrescente',
  'No symbols: only the I/O markers of the inputs and outputs you type in.': 'Sem símbolos: só os marcadores de E/S das entradas e saídas que escrever.',
  'N flip-flops side by side: q takes d at the rising edge of clk, while ce = 1; rst sets it to 0.': 'N flip-flops lado a lado: q toma o valor de d no flanco ascendente de clk, enquanto ce = 1; rst põe-no a 0.',
  'N flip-flops in a chain: at the rising edge of clk, q moves one place to the left and its bit 0 takes the serial input si.': 'N flip-flops em cadeia: no flanco ascendente de clk, q desloca-se uma posição para a esquerda e o seu bit 0 toma o valor da entrada série si.',
  'A binary counter of N bits: q counts at the rising edge of clk, while ce = 1; rst sets it to 0.': 'Um contador binário de N bits: q conta no flanco ascendente de clk, enquanto ce = 1; rst põe-no a 0.',
  'A counter and a comparator: when q reaches N-1, the comparator clears the counter at the next count, so q goes 0 to N-1; tc marks the last count, to chain another counter.': 'Um contador e um comparador: quando q chega a N-1, o comparador repõe o contador a zero na contagem seguinte, e q vai de 0 a N-1; tc assinala a última contagem, para encadear outro contador.',
  'A counter and a comparator give tick, 1 for one clock period in every N: connect it to a clock enable, rather than making another clock.': 'Um contador e um comparador dão tick, a 1 durante um período de relógio em cada N: ligue-o a um enable do relógio, em vez de criar outro relógio.',
  'A free counter compared with the duty kept in a register (load = 1 takes it): pwm is 1 for duty clocks in every 2^N, to dim an LED.': 'Um contador livre comparado com o duty guardado num registo (load = 1 toma-o): pwm fica a 1 durante duty relógios em cada 2^N, para regular o brilho de um LED.',
  'A flip-flop keeps the input of one clock ago and a gate compares it with the present one: pulse is 1 for one clock period at each edge of d.': 'Um flip-flop guarda a entrada de há um relógio e uma porta compara-a com a atual: pulse fica a 1 durante um período de relógio em cada flanco de d.',
  "For a button: two flip-flops bring d into the clock's domain, and a third one samples it once every N clocks, longer than the bouncing lasts; q is the clean input.": 'Para um botão: dois flip-flops trazem d para o domínio do relógio e um terceiro amostra-o uma vez em cada N relógios, mais tempo do que duram os ressaltos; q é a entrada limpa.',
  'One adder for both: sub = 1 chooses the complement of b and adds 1 through the carry in, so s = a - b; ov says that the signed result does not fit.': 'Um só somador para as duas operações: sub = 1 escolhe o complemento de b e soma 1 pelo transporte de entrada, e s = a - b; ov indica que o resultado com sinal não cabe.',
  'An adder and a register in a loop: at each rising edge of clk, while ce = 1, q takes q + d; rst sets it to 0.': 'Um somador e um registo em ciclo: em cada flanco ascendente de clk, enquanto ce = 1, q toma o valor de q + d; rst põe-no a 0.',
  'The digits of d shown one at a time, too fast to see: a tick every N clocks moves a counter, which chooses the digit and lights its anode; a multiplexer of constants gives its segments. seg (gfedcba) and an are active low.': 'Os dígitos de d mostrados um de cada vez, depressa demais para se notar: um tick em cada N relógios faz avançar um contador, que escolhe o dígito e acende o seu ânodo; um multiplexador de constantes dá os seus segmentos. seg (gfedcba) e an são ativos a 0.',
  'One bit added with XOR, AND and OR gates: s = a xor b xor ci, co = a and b, or (a xor b) and ci.': 'Um bit somado com portas XOR, AND e OR: s = a xor b xor ci, co = a and b, ou (a xor b) and ci.',
  'Number of states (N):': 'Número de estados (N):', 'Number of states (N, even):': 'Número de estados (N, par):', 'Number of places (N):': 'Número de lugares (N):',
  'Buffer size (N):': 'Tamanho do buffer (N):', 'Resources (N):': 'Recursos (N):', 'Users (M):': 'Utilizadores (M):', 'Pattern (bits or regular expression):': 'Padrão (bits ou expressão regular):',
  'Overlapping matches:': 'Ocorrências sobrepostas:', 'yes (1011011: two)': 'sim (1011011: duas)', 'no (1011011: one)': 'não (1011011: uma)',
  'Moore (the output on a state)': 'Moore (a saída num estado)', 'Mealy (the output on a transition)': 'Mealy (a saída numa transição)',
  'No inputs or outputs, two states: type in your own.': 'Sem entradas nem saídas, dois estados: escreva os seus.',
  'N states in a cycle, one at each clock edge; the output q is the count (0 to N-1).': 'N estados em ciclo, um a cada flanco do relógio; a saída q é a contagem (0 a N-1).',
  'N states in a cycle: up = 1 counts up, up = 0 counts down; the output q is the count.': 'N estados em ciclo: up = 1 conta para cima, up = 0 para baixo; a saída q é a contagem.',
  'N states in a cycle: it counts while en = 1 and stays while en = 0; the output q is the count.': 'N estados em ciclo: conta enquanto en = 1 e fica enquanto en = 0; a saída q é a contagem.',
  'N states in a cycle, the output q one-hot: one bit set, moving one place at each clock edge.': 'N estados em ciclo, a saída q one-hot: um bit a 1, que avança uma posição a cada flanco do relógio.',
  'N states (an even number) in a cycle, the output q of N/2 bits a twisted ring: 000, 001, 011, 111, 110, 100…': 'N estados (um número par) em ciclo, a saída q de N/2 bits um anel torcido: 000, 001, 011, 111, 110, 100…',
  'The input x read one bit at each clock edge; the output z is 1 when the last bits read are the pattern: bits (1011) or a regular expression over 0 and 1, with . or [01] any bit, ( ), |, *, +, ?, {n}, {n,m} (1(01)*1, 10+1, 110|101).':
    'A entrada x lida um bit a cada flanco do relógio; a saída z é 1 quando os últimos bits lidos são o padrão: bits (1011) ou uma expressão regular sobre 0 e 1, com . ou [01] qualquer bit, ( ), |, *, +, ?, {n}, {n,m} (1(01)*1, 10+1, 110|101).',
  'Green, yellow, red in turn, each until the input t (its time is up) is 1; the outputs green, yellow and red light the lamps.': 'Verde, amarelo, vermelho à vez, cada um até a entrada t (o seu tempo acabou) ser 1; as saídas green, yellow e red acendem as lâmpadas.',
  'No inputs or outputs, two state boxes chained: add your own.': 'Sem entradas nem saídas, duas caixas de estado encadeadas: acrescente as suas.',
  'N state boxes chained in a cycle, each one setting the output q to its count.': 'N caixas de estado encadeadas em ciclo, cada uma a pôr na saída q a sua contagem.',
  'N state boxes in a cycle, a decision on up after each: up = 1 to the next, up = 0 to the previous; q is the count.': 'N caixas de estado em ciclo, uma decisão sobre up depois de cada uma: up = 1 para a seguinte, up = 0 para a anterior; q é a contagem.',
  'IDLE (ready) waits for start, RUN (busy) waits for done, FINISH (ready) goes back to IDLE.': 'IDLE (ready) espera por start, RUN (busy) espera por done, FINISH (ready) volta a IDLE.',
  'IDLE waits for req; ACK sets ack while req stays 1, then back to IDLE.': 'IDLE espera por req; ACK põe ack a 1 enquanto req fica a 1, depois volta a IDLE.',
  'No places yet: draw your own.': 'Ainda sem lugares: desenhe os seus.',
  'N places in a ring, one token going round: a transition fires while go = 1; the output q is the number of the marked place.': 'N lugares em anel, uma marca a dar a volta: uma transição dispara enquanto go = 1; a saída q é o número do lugar marcado.',
  'A buffer of N items: produce (put = 1) takes a free slot, consume (get = 1) gives it back; can_put and has_data say whether there is room and data.': 'Um buffer de N itens: produce (put = 1) ocupa uma posição livre, consume (get = 1) devolve-a; can_put e has_data dizem se há espaço e dados.',
  'Two processes share one token: req1 / req2 ask for it, grant1 / grant2 say who has it; never both.': 'Dois processos partilham uma marca: req1 / req2 pedem-na, grant1 / grant2 dizem quem a tem; nunca os dois.',
  'go splits the token into two branches, each going on with its input (a, b); they join again when both are done.': 'go divide a marca em dois ramos, cada um a avançar com a sua entrada (a, b); voltam a juntar-se quando ambos acabam.',
  'M users share N resources: req takes one (if any is free), rel gives one back; active while some user has one.': 'M utilizadores partilham N recursos: req toma um (se houver livre), rel devolve um; active enquanto algum utilizador tiver um.',
  // the sequence detector's pattern refused (core/regex-automata.js, core/seq-detector.js, #4902; those with a position: WIZARDS_PT_PATTERNS)
  'Pattern: a bit string (1011) or a regular expression over 0 and 1 (1(01)*1).': 'Padrão: uma sequência de bits (1011) ou uma expressão regular sobre 0 e 1 (1(01)*1).',
  'Pattern: an empty alternative before the end.': 'Padrão: uma alternativa vazia antes do fim.',
  'Pattern: it matches no bit string.': 'Padrão: não corresponde a nenhuma sequência de bits.',
  'Pattern: it matches the empty string (no bits), so z would always be 1: make every match at least one bit long.':
    'Padrão: corresponde à sequência vazia (sem bits), e z seria sempre 1: faça cada correspondência ter pelo menos um bit.',
  'Pattern: too big: its automaton would have too many states.': 'Padrão: demasiado grande: o autómato teria estados a mais.',
  'A Johnson counter has an even number of states.': 'Um contador Johnson tem um número par de estados.',
  "The template's state boxes, the first one the initial state (after the reset): rename them here; change the chart in the editor.":
    'As caixas de estado do modelo, a primeira o estado inicial (depois do reset): mude-lhes o nome aqui; mude o diagrama no editor.',
  // the UCF Wizard
  'UCF Wizard': 'Assistente de UCF', 'Ports and Pins': 'Portos e Pinos', 'Signal': 'Sinal', 'Pin': 'Pino', 'Module:': 'Módulo:',
  'Assign from Board': 'Atribuir pela Placa', 'e.g. P4': 'p. ex. P4', 'The project has no design module.': 'O projeto não tem módulos de desenho.',
  'No board selected (Project ▸ Design Properties): type the package pin of each bit of the module\'s ports.':
    'Nenhuma placa escolhida (Projeto ▸ Propriedades do Desenho): escreva o pino do encapsulamento de cada bit dos portos do módulo.',
  // Toolchain Settings (#6800): the project's device's toolchain and programmer, this computer's installed tools
  'Toolchain:': 'Cadeia de ferramentas:', 'This project': 'Este projeto', 'Installed tools (this computer)': 'Ferramentas instaladas (este computador)',
  'Supported devices': 'Dispositivos suportados', 'Xilinx ISE runs:': 'O Xilinx ISE corre:',
  'Open a project to choose its toolchain and programmer.': 'Abra um projeto para escolher a sua cadeia de ferramentas e o seu programador.',
  'This project has no FPGA of its own (a Circuit or multi-device project): no toolchain to choose.': 'Este projeto não tem FPGA própria (um projeto de Circuito ou de Sistema): não há cadeia de ferramentas a escolher.',
  'The browser edition runs the Silinx toolchain alone: AMD Vivado and Intel Quartus Prime run in the Silinx application (npm start; File > Export Project (.zip)… moves a project there).':
    'A edição no navegador corre só a toolchain Silinx: o AMD Vivado e o Intel Quartus Prime correm na aplicação Silinx (npm start; Ficheiro > Exportar Projeto (.zip)… leva um projeto para lá).',
  'Silinx no longer synthesizes with Xilinx ISE (XST). ISE builds the description of a Spartan-3E or Spartan-6 device that Silinx does not ship, and runs iMPACT.':
    'O Silinx já não sintetiza com o Xilinx ISE (XST). O ISE constrói a descrição de um dispositivo Spartan-3E ou Spartan-6 que o Silinx não traz, e corre o iMPACT.',
  'Silinx toolchain:': 'Toolchain Silinx:',
  // Project Properties (#6808): the project's name and mode, out of Design Properties (the device's)
  'Project Properties…': 'Propriedades do Projeto…', 'Project Properties': 'Propriedades do Projeto',
  'This project has no FPGA of its own: its name and its mode are in Project Properties (the project\'s menu in the Design pane, or the Project menu).':
    'Este projeto não tem FPGA própria: o seu nome e o seu modo estão nas Propriedades do Projeto (o menu do projeto no painel Projeto, ou o menu Projeto).',
};

// a parameter's label in a message (its field's, without the colon)
const label = what => (WIZARDS_PT[`${what}:`] || `${what}:`).replace(/:$/, '');

// the profiles' labels in Portuguese (#5440), in the messages that name them
const PROFILE_PT = { 'Digital Logic': 'Lógica Digital', FPGA: 'FPGA', 'Embedded / SoC': 'Embebido / SoC', System: 'Sistema' };
// a mode change's lines (#5755, core/mode-change.js): what is done, what is lost (in Change Mode's note and, a WARNING, in
// the console)
const MODE_PT = { 'a circuit': 'um circuito', 'a single device': 'um dispositivo único', 'a multi-device project': 'um projeto multidispositivo' };
const MODE_LINES = [
  [/^its board (\S+)$/, 'a sua placa $1'], [/^its device, no board yet$/, 'o seu dispositivo, ainda sem placa'],
  [/^its constraints file (\S+), to be written$/, 'o seu ficheiro de restrições $1, a escrever'],
  [/^its (board|drawings) the System's first node, (\S+)( \(\S+\))?$/, (_, w, n, b) => `${w === 'board' ? 'a sua placa' : 'os seus desenhos'} o primeiro nó do Sistema, ${n}${b || ''}`],
  [/^its files moved into the node's folder, (\S+) \((.+)\)$/, 'os seus ficheiros movidos para a pasta do nó, $1 ($2)'],
  [/^its System document (\S+) written, no bench: its board (\S+) has no bench part yet$/, 'o seu documento de Sistema $1 escrito, sem bancada: a sua placa $2 ainda não tem peça de bancada'],   // (#6714)
  [/^its System document (\S+) written, no bench: it has no board yet$/, 'o seu documento de Sistema $1 escrito, sem bancada: ainda não tem placa'],
  [/^its bench (\S+) made, its board on it as the node (\S+)$/, 'a sua bancada $1 feita, a sua placa nela como o nó $2'],
  // (every project its bench, #6834, #6866: its board placed on it, taken off it, the System's)
  [/^its bench (\S+) the System's, its board on it the node (\S+)$/, 'a sua bancada $1 a do Sistema, a sua placa nela o nó $2'],
  [/^its board placed on its bench (\S+)$/, 'a sua placa colocada na sua bancada $1'],
  [/^its board's part on its bench (\S+) \(([^)]+)\), and its wires' ends there$/, 'a peça da sua placa na sua bancada $1 ($2), e as pontas dos seus fios aí'],
  [/^the node (\S+) the project's( \(\S+\))?$/, (_, n, b) => `o nó ${n} o do projeto${b || ''}`],
  [/^its Preferred Language (\S+), the node's \((\S+)\)$/, 'a sua Linguagem Preferida $1, a do nó ($2)'],   // (#6266)
  [/^the node (\S+) \((.+)\) leaves the project: its folder (\S+) stays on the disk$/, 'o nó $1 ($2) sai do projeto: a sua pasta $3 fica no disco'],
  [/^the node (\S+) \((.+)\) leaves the project$/, 'o nó $1 ($2) sai do projeto'],
  [/^its (\d+) links? \((.+)\)$/, (_, k, l) => `${k === '1' ? 'a sua ligação' : `as suas ${k} ligações`} (${l})`],
  [/^its System document (\S+) \(it stays in the folder, out of the flow\)$/, 'o seu documento de Sistema $1 (fica na pasta, fora do fluxo)'],
  [/^the sources of the other nodes leave the project's list: (.+)$/, 'as fontes dos outros nós saem da lista do projeto: $1'],
  [/^its board, (\S+)$/, 'a sua placa, $1'], [/^its constraints file (\S+) \(it stays on the disk\)$/, 'o seu ficheiro de restrições $1 (fica no disco)'],
  [/^its HDL and C sources no drawing makes leave the project \(they stay on the disk\): (.+)$/, 'as suas fontes HDL e C que nenhum desenho faz saem do projeto (ficam no disco): $1'],
  [/^its implementation, emulation and programming$/, 'a sua implementação, emulação e programação'],
  [/^its board the System's first node, (\S+) \((\S+)\), its files in its folder already$/, 'a sua placa o primeiro nó do Sistema, $1 ($2), os seus ficheiros já na sua pasta'],
  [/^its System document (\S+) rewritten with the node alone$/, 'o seu documento de Sistema $1 reescrito só com o nó'],
  [/^its bench (\S+) \(it stays in the folder, out of the flow\)$/, 'a sua bancada $1 (fica na pasta, fora do fluxo)'],   // (#6477)
  [/^its bench (\S+) rewritten with the node alone$/, 'a sua bancada $1 reescrita só com o nó'],
  [/^its System document (\S+) rewritten with the node alone and its shield$/, 'o seu documento de Sistema $1 reescrito só com o nó e o seu shield'],   // (#5898)
];
const modeLine = l => { const m = MODE_LINES.find(([re]) => re.test(l)); return m ? l.replace(m[0], m[1]) : l; };
export const WIZARDS_PT_PATTERNS = [
  // (Toolchain Settings, #6800: a toolchain's status, the project's toolchain saved)
  [/^(Xilinx ISE 14\.7|AMD Vivado|Intel Quartus Prime): (available|not available)$/, (m, n, a) => `${n}: ${a === 'available' ? 'disponível' : 'não disponível'}`],
  [/^Toolchain of (.+): (Silinx toolchain|Xilinx ISE 14\.7|AMD Vivado|Intel Quartus Prime)(?:; programmer: (.+?)(?:, cable (.+))?)?\.$/,
    (m, p, n, g, c) => `Cadeia de ferramentas de ${p}: ${n === 'Silinx toolchain' ? 'toolchain Silinx' : n}${g ? `; programador: ${g === 'the board\'s default' ? 'o da placa' : g}${c ? `, cabo ${c}` : ''}` : ''}.`],
  // (Change Mode down refused while the project holds what the lower mode hides, #6590: core/mode-parts.js downRefusal)
  [/^the project '(.+)' cannot go down to (a single device|a circuit): it holds (.+), which a (?:single device|Circuit) project has not; take (them|it) off its bench first \(nothing is changed\)$/, (m, p, to, what, them) => {
    const M = { 'a single device': ['dispositivo único', 'um projeto de dispositivo único'], 'a circuit': ['circuito', 'um projeto de Circuito'] };
    const w = what.replace(/(\d+) boards? \(([^)]*)\)/g, (x, n, ids) => `${n} placa(s) (${ids})`).replace(/: a single device project holds one/, ': um projeto de dispositivo único tem uma')
      .replace(/(\d+) instruments? \(([^)]*)\)/g, (x, n, ids) => `${n} instrumento(s) (${ids})`).replace(/(\d+) links? \(([^)]*)\)/g, (x, n, ids) => `${n} ligação(ões) (${ids})`);
    return `o projeto '${p}' não pode descer para ${M[to][0]}: tem ${w}, que ${M[to][1]} não tem; tire-${them === 'them' ? 'os' : 'o'} da sua bancada primeiro (nada é alterado)`;
  }],
  // (Change Mode up to System refused, #6714: core/mode-change.js: a Circuit project's drawings)
  [/^the project '(.+)' is a Circuit project: going up to a multi-device project, its drawings go to an FPGA board first, the System's first node: give its board$/,
    "o projeto '$1' é um projeto de Circuito: ao subir para multidispositivo, os seus desenhos passam primeiro para uma placa FPGA, o primeiro nó do Sistema: indique a sua placa"],
  [/^the project '(.+)' holds a System document, (\S+): a multi-device project's System is its bench, made going up; remove \2 from the project's folder first$/,
    "o projeto '$1' tem um documento de Sistema, $2: o Sistema de um projeto multidispositivo é a sua bancada, feita ao subir; retire $2 da pasta do projeto primeiro"],
  [/^a board or a device is given going up from Circuit only$/, 'uma placa ou um dispositivo só se indica ao subir de Circuito'],
  // (the console's lines of the wizards and of New Project, Design Properties, Toolchain Settings, Check for Updates…, #6274)
  [/^XADC Wizard: (wrote again|created) (\S+), the module (\S+): (.+)\.$/, (m, w, p, mod, ch) => `Assistente do XADC: ${w === 'created' ? 'criado' : 'escrito de novo'} ${p}, o módulo ${mod}: ${ch}.`],
  [/^The previous project '(.+)' was restored\.$/, "O projeto anterior '$1' foi reposto."],
  [/^The previous project '(.+)' is in the workspace \.trash folder\.$/, "O projeto anterior '$1' está na pasta .trash da pasta de trabalho."],
  [/^Project '(.+)' replaced( \(the old one is in the workspace \.trash folder\))?\.$/, (m, p, old) => `Projeto '${p}' substituído${old ? ' (o antigo está na pasta .trash da pasta de trabalho)' : ''}.`],
  [/^Added (\d+) source file\(s\)\.$/, '$1 ficheiro(s) de código adicionado(s).'],
  [/^check the pin locations in (\S+) — they must exist on the (\S+) package\.$/, 'verifique as localizações dos pinos em $1 — têm de existir no encapsulamento $2.'],
  [/^Toolchain settings saved \(([^:]+): (.+)\)\.$/, 'Definições da Toolchain guardadas ($1: $2).'],
  [/^Silinx (.+) is the version this site serves\.$/, 'O Silinx $1 é a versão que este site serve.'],
  [/^Silinx (.+) is up to date \(latest release on GitHub: (.+)\)\.$/, 'O Silinx $1 está atualizado (última versão no GitHub: $2).'],
  // (a System as the top, #5402: web/js/system-top-ui.js)
  [/^(\S+): its System (\S+) its top\.$/, '$1: o seu Sistema $2 é o topo.'],
  [/^the multi-device project '(.+)' has no bench \((\S+)\)$/, "o projeto multidispositivo '$1' não tem bancada ($2)"],
  // (Set as Top Module on a System document of a project that is no multi-device project, refused, #6714: core/system-top.js)
  [/^the project '(.+)' is no multi-device project: a multi-device project's top is its bench \((\S+)\), a second device placed on it makes it one \(#6906; the MCP's edit_circuit\)$/,
    "o projeto '$1' não é um projeto multidispositivo: o topo de um projeto multidispositivo é a sua bancada ($2), um segundo dispositivo colocado nela torna-o um (#6906; o edit_circuit do MCP)"],
  // (a module of a multi-device project: its FPGA node's top, #5583)
  [/^(Set as Top Module: )?'(.+)' is now (\S+)'s top module \(the System (\S+) stays the project's top\)\.?$/,
    (m, p, mod, n, sys) => `${p ? 'Definir como Módulo de Topo: ' : ''}'${mod}' é agora o módulo de topo de ${n} (o Sistema ${sys} continua o topo do projeto)${m.endsWith('.') ? '.' : ''}`],
  [/^(Set as Top Module: )?'(.+)' is already (\S+)'s top module\.?$/, (m, p, mod, n) => `${p ? 'Definir como Módulo de Topo: ' : ''}'${mod}' já é o módulo de topo de ${n}${m.endsWith('.') ? '.' : ''}`],
  [/^'(.+)' is in no board's folder of the bench: a multi-device project's top is its bench, and an FPGA board's top module is a module of its folder$/,
    "'$1' não está na pasta de nenhuma placa da bancada: o topo de um projeto multidispositivo é a sua bancada, e o módulo de topo de uma placa FPGA é um módulo da sua pasta"],
  [/^'(.+)' is in the folder of (\S+), a (.+) node: only an FPGA node has a top module, a microcontroller a program$/,
    (m, mod, n, k) => `'${mod}' está na pasta de ${n}, um nó ${{ Microcontroller: 'Microcontrolador', 'Serial terminal': 'Terminal série', Circuit: 'Circuito' }[k] ?? k}: só um nó FPGA tem módulo de topo, um microcontrolador um programa`],
  // (a microcontroller's program as its top, #7197)
  [/^(Set as Top Module: )?(\S+) is now (\S+)'s program, its top \(its firmware (\S+)\)\.?$/,
    (m, p, f, n, fw) => `${p ? 'Definir como Módulo de Topo: ' : ''}${f} é agora o programa de ${n}, o seu topo (o seu firmware ${fw})${m.endsWith('.') ? '.' : ''}`],
  [/^(Set as Top Module: )?(\S+) is already (\S+)'s program\.?$/, (m, p, f, n) => `${p ? 'Definir como Módulo de Topo: ' : ''}${f} já é o programa de ${n}${m.endsWith('.') ? '.' : ''}`],
  [/^(\S+) is no program of (\S+) \((a MicroPython \.py|an \.ino, a C or C\+\+ source, or an assembly program)\)$/,
    (m, f, n, k) => `${f} não é um programa de ${n} (${k.startsWith('a MicroPython') ? 'um .py de MicroPython' : 'um .ino, uma fonte C ou C++, ou um programa em assembly'})`],
  [/^(\S+) has unsaved changes: save it first$/, '$1 tem alterações por guardar: guarde-o primeiro'],
  // (the browser edition's first run, #4962)
  [/^This browser's storage has (\d+) project\(s\): (.*)\. Copy them into the folder '(.*)'\? Move… copies them, then deletes them from this browser's storage once you confirm\.$/,
    "O armazenamento deste navegador tem $1 projeto(s): $2. Copiá-los para a pasta '$3'? Mover… copia-os e depois apaga-os do armazenamento deste navegador, depois de confirmar."],
  [/^Delete (\d+) project\(s\) from this browser's storage: (.*)\? They are now in the folder '(.*)'; this cannot be undone\.$/,
    "Apagar $1 projeto(s) do armazenamento deste navegador: $2? Estão agora na pasta '$3'; não se pode desfazer."],
  // a file changed meanwhile by another writer (core/text-tag.js, #5915)
  [/^'(.+)' was changed meanwhile \(by another window, tab or tool\): not written over; reopen it to see that change, or save again to keep yours$/, "'$1' foi alterado entretanto (por outra janela, separador ou ferramenta): não escrito por cima; reabra-o para ver essa alteração, ou guarde de novo para manter a sua"],
  // a document a newer Silinx saved (core/doc-format.js, #4756)
  [/^(.+) was saved by a newer Silinx \(its format (\d+); this one reads up to (\d+)\): opened read-only, so that it is not saved in the older format and loses nothing: update Silinx to change it$/, '$1 foi guardado por um Silinx mais recente (o seu formato $2; este lê até ao $3): aberto só de leitura, para não ser guardado no formato antigo nem perder nada: atualize o Silinx para o alterar'],
  [/^(.+) is in an older format \((\d+); this Silinx writes (\d+)\): it is read in the new one and written so on its next save, a version of the project kept first$/, '$1 está num formato antigo ($2; este Silinx escreve o $3): é lido no novo e escrito assim ao guardá-lo, guardada antes uma versão do projeto'],
  [/^a project of a newer Silinx version \(its format (\d+); this one reads up to (\d+)\): opened read-only, nothing of it written here: update Silinx to change it$/, 'um projeto de uma versão mais recente do Silinx (o seu formato $1; este lê até ao $2): aberto só de leitura, nada dele escrito aqui: atualize o Silinx para o alterar'],
  [/^'(.+)' is a project of a newer Silinx version \(its format (\d+); this one writes (\d+)\): not written, which would lose what that Silinx added: update Silinx to change it$/, "'$1' é um projeto de uma versão mais recente do Silinx (o seu formato $2; este escreve o $3): não escrito, o que perderia o que esse Silinx acrescentou: atualize o Silinx para o alterar"],
  [/^'(.+)' was saved by a newer Silinx \(its format (\d+); this one writes (\d+)\): not written in the older format, which would lose what that Silinx added: update Silinx to change it$/, "'$1' foi guardado por um Silinx mais recente (o seu formato $2; este escreve o $3): não escrito no formato antigo, que perderia o que esse Silinx acrescentou: atualize o Silinx para o alterar"],
  // a design and simulation project's refusals (core/project-kind.js, the MCP server's too, #3780)
  [/^(.*): a design and simulation project has drawings only: choose a board in Design Properties to add HDL sources$/, '$1: um projeto só de desenho e simulação tem apenas desenhos: escolha uma placa nas Propriedades do Desenho para acrescentar fontes HDL'],
  [/^(.*): a design and simulation project does not show its HDL \(its drawings are its sources\)$/, '$1: um projeto só de desenho e simulação não mostra o HDL (as fontes são os desenhos)'],
  [/^the project '(.*)' is a design and simulation project \(no FPGA\): choose a board in Design Properties to implement, emulate or program it$/, "o projeto '$1' é só de desenho e simulação (sem FPGA): escolha uma placa nas Propriedades do Desenho para o implementar, emular ou programar"],
  [/^the project '(.*)' cannot become a design and simulation project: its HDL and C sources are not drawings \((.*)\)$/, "o projeto '$1' não pode passar a só desenho e simulação: as fontes HDL e C não são desenhos ($2)"],
  // a project's name (core/project-name.js: the New Project wizard's, the imports', the server's, #3538)
  [/^invalid project name '(.*)': a letter, then up to 63 letters, digits, - and _$/, "nome de projeto inválido '$1': uma letra, depois até 63 letras, dígitos, - e _"],
  [/^A project named '(.*)' already exists: choose another name\.$/, "Já existe um projeto chamado '$1': escolha outro nome."],
  // Rename Project… (core/project-rename.js, #4641)
  [/^'(.*)' is the project's name already$/, "'$1' já é o nome do projeto"],
  [/^A project named '(.*)' already exists\.\n\nReplace it\? The existing project will be deleted from this browser\.$/, "Já existe um projeto chamado '$1'.\n\nSubstituí-lo? O projeto existente será apagado deste browser."],
  [/^A project named '(.*)' already exists\.\n\nReplace it\? The existing project is moved to the workspace \.trash folder\.$/, "Já existe um projeto chamado '$1'.\n\nSubstituí-lo? O projeto existente é movido para a pasta .trash da pasta de trabalho."],
  [/^The template's port '(.*)' was removed: put it back, or choose another template or parameters on the Template page\.$/, "O porto '$1' do modelo foi removido: reponha-o, ou escolha outro modelo ou outros parâmetros na página Modelo."],
  [/^The port '(.*)' is wired by the template, with its direction and width: change them on the Template page, or in the schematic editor after creating it\.$/, "O porto '$1' é ligado pelo modelo, com a sua direção e largura: altere-as na página Modelo, ou no editor de esquemáticos depois de o criar."],
  // the sequence detector's pattern refused at a position (core/regex-automata.js, #4902)
  [/^Pattern: '(.)' at position (\d+): not a bit \(0, 1\) nor one of \. \[ \] \( \) \| \* \+ \? \{ \}\.$/, "Padrão: '$1' na posição $2: não é um bit (0, 1) nem um de . [ ] ( ) | * + ? { }."],
  [/^Pattern: '(.)' at position (\d+) without its ([()])\.$/, "Padrão: '$1' na posição $2 sem o seu $3."],
  [/^Pattern: '\(' at position (\d+): an empty group\.$/, "Padrão: '(' na posição $1: um grupo vazio."],
  [/^Pattern: nothing before '(.)' at position (\d+) to repeat\.$/, "Padrão: nada antes de '$1' na posição $2 para repetir."],
  [/^Pattern: an empty alternative before '(.)' at position (\d+)\.$/, "Padrão: uma alternativa vazia antes de '$1' na posição $2."],
  [/^Pattern: '\[' at position (\d+): \[ \] holds the bits it allows, 0, 1 or both, then \]\.$/, "Padrão: '[' na posição $1: [ ] contém os bits que admite, 0, 1 ou ambos, e depois ]."],
  [/^Pattern: '\{' at position (\d+): \{n\}, \{n,\} or \{n,m\}, whole numbers from 0 to (\d+), n ≤ m\.$/, "Padrão: '{' na posição $1: {n}, {n,} ou {n,m}, números inteiros de 0 a $2, n ≤ m."],
  [/^Pattern: at most (\d+) characters\.$/, 'Padrão: no máximo $1 carateres.'],
  [/^Pattern: its detector would have (\d+) states, more than (\d+)\.$/, 'Padrão: o detetor teria $1 estados, mais de $2.'],
  [/^(.*): a whole number from (-?\d+) to (-?\d+)\.$/, (m, what, lo, hi) => `${label(what)}: um número inteiro de ${lo} a ${hi}.`],
  [/^(.*): choose one\.$/, (m, what) => `${label(what)}: escolha um.`],
  [/^The names of the inputs \(1 to (\d+)\) and of the outputs, separated by commas; or an expression, whose variables are the inputs and whose name \(else f\) the output, its column filled in\.$/,
    'Os nomes das entradas (1 a $1) e das saídas, separados por vírgulas; ou uma expressão, cujas variáveis são as entradas e cujo nome (senão f) é a saída, com a coluna preenchida.'],
  [/^Inputs: 1 to (\d+) \(there are (\d+)\)\.$/, 'Entradas: 1 a $1 (há $2).'], [/^'(.*)' is not a valid name\.$/, "'$1' não é um nome válido."],
  [/^'(.*)' is used twice\.$/, "'$1' é usado duas vezes."],
  [/^State '(.*)': (.*)\.$/, "Estado '$1': $2."], [/^Two states are named '(.*)'\.$/, "Há dois estados com o nome '$1'."],
  [/^Each bit of the module's ports on a pin of the (.*): assigned from the board by their names \(clk, led, sw, btn…\) and directions; change them at will\.$/,
    'Cada bit dos portos do módulo num pino da $1: atribuído pela placa pelos nomes (clk, led, sw, btn…) e pelas direções; mude-os à vontade.'],
  // (a Petri net's places and transitions too, core/petri.js validatePetri, #5185)
  [/^'(.*)' is used twice \((the clock|the reset|input|output|place|transition) and (the clock|the reset|input|output|place|transition)\)$/, (m, n, a, b) => {
    const W = { 'the clock': 'o relógio', 'the reset': 'o reset', input: 'entrada', output: 'saída', place: 'lugar', transition: 'transição' };
    return `'${n}' é usado duas vezes (${W[a]} e ${W[b]})`;
  }],
  [/^Not assigned: (.*)\.$/, 'Por atribuir: $1.'], [/^The pin (\S+) is given to (\S+) and (\S+)\.$/, 'O pino $1 está dado a $2 e a $3.'],
  [/^The wizard will create (\S+), the project's constraints file:$/, 'O assistente vai criar $1, o ficheiro de restrições do projeto:'],
  [/^The wizard will create (\S+):$/, 'O assistente vai criar $1:'],
  // the other families' constraints wizards (#2296): their names, their refusals (core/constraints-wizard.js)
  [/^(PCF|LPF|CST|CCF|XDC|QSF) Wizard$/, 'Assistente de $1'],
  [/^(set_io|LOCATE COMP|IO_LOC) (\S+): (\S+) is not a pin of the (\S+) package \(1…(\d+)\)\.$/, '$1 $2: $3 não é um pino do encapsulamento $4 (1…$5).'],
  [/^(set_io|LOCATE COMP|IO_LOC) (\S+): (\S+) is not a pin of the (\S+) package \(its balls look like A1, B12, AA3\)\.$/, '$1 $2: $3 não é um pino do encapsulamento $4 (as suas esferas são como A1, B12, AA3).'],
  [/^IO_TYPE=(\S+) of (\S+): the pin (\S+) \((\S+)\) is in a bank at ([\d.]+) V on the (.+) \((\S+)\), not ([\d.]+) V\.$/, 'IO_TYPE=$1 de $2: o pino $3 ($4) está num banco a $5 V na $6 ($7), não a $8 V.'],
  // (a profile change, #5440: core/project-profile.js profileNote, profileChangedText, and its refusals; the profile's
  // label translated in them)
  [/^(\S+): (Digital Logic|FPGA|Embedded \/ SoC|System) now: its System may have (.+) nodes \(nothing converted, nothing deleted\)\.$/,
    (_, n, p, k) => `${n}: agora ${PROFILE_PT[p]}: o seu Sistema pode ter nós ${k} (nada convertido, nada apagado).`],
  [/^the project '(.+)' cannot be (Digital Logic|FPGA|Embedded \/ SoC|System): its (nodes?) (.+) (?:are|is) not allowed \(.+ allows (.+)\)$/,
    (_, n, p, one, list, allows) => `o projeto '${n}' não pode ser ${PROFILE_PT[p]}: ${one === 'node' ? `o seu nó ${list} não é permitido` : `os seus nós ${list} não são permitidos`} (${PROFILE_PT[p]} permite ${allows})`],
  [/^the project '(.+)' cannot be (Digital Logic|FPGA|Embedded \/ SoC|System): its top is its System \(Set as Top Module on one of its modules first\)$/,
    (_, n, p) => `o projeto '${n}' não pode ser ${PROFILE_PT[p]}: o seu topo é o seu Sistema (primeiro Definir como Módulo de Topo num dos seus módulos)`],
  // (a mode change, #5755: core/mode-change.js modeChangeText, its refusals)
  ...MODE_LINES,
  [/^(\S+): (a circuit|a single device|a multi-device project) now \(nothing lost\)\.$/, (_, n, m) => `${n}: agora ${MODE_PT[m]} (nada perdido).`],
  [/^(\S+): (a circuit|a single device|a multi-device project) now \(nothing deleted: what left the project stays on the disk\)\.$/, (_, n, m) => `${n}: agora ${MODE_PT[m]} (nada apagado: o que saiu do projeto fica no disco).`],
  [/^WARNING: lost: (.+)$/, (_, l) => `AVISO: perdido: ${modeLine(l)}`],
  [/^lost: (.+)$/, (_, l) => `perdido: ${modeLine(l)}`],
  [/^the project '(.+)' is a (Circuit project|single device project|multi-device project) already$/, (_, n, m) => `o projeto '${n}' já é ${{ 'Circuit project': 'um projeto de Circuito', 'single device project': 'um projeto de dispositivo único', 'multi-device project': 'um projeto multidispositivo' }[m]}`],
  // (a processor board's project, #5756: core/processor-board.js processorProjectText)
  [/^Single device project '(.+)' made for the (.+): its firmware (\S+), which blinks its LED\.$/, "Projeto de dispositivo único '$1' criado para a $2: o seu firmware $3, que faz piscar o seu LED."],
  // (an STM32 board's, #6647: its main.c, its .hex its Build's)
  [/^Single device project '(.+)' made for the (.+): its program (\S+), which blinks its LED: Implement's Build makes its firmware (\S+)\.$/, "Projeto de dispositivo único '$1' criado para a $2: o seu programa $3, que faz piscar o seu LED: o Construir da Implementação faz o seu firmware $4."],
  [/^Single device project '(.+)' made for the (.+): its firmware (\S+), which beats a heart on its display\.$/, "Projeto de dispositivo único '$1' criado para a $2: o seu firmware $3, que faz bater um coração no seu ecrã."],   // (#6646)
  // (an Explorer 16/32's: its sources Add Source's, #6093, #6104)
  [/^Single device project '(.+)' made for the (.+): no firmware yet: its row's Add Source makes its program in (\S+) \(its main\.c, XC16's starter\), and Implement's Build its \.hex \(the MCP's new_source and run_process firmware\)\.$/,
    "Projeto de dispositivo único '$1' criado para a $2: ainda sem firmware: o Adicionar Fonte da sua linha faz o seu programa em $3 (o seu main.c, o modelo do XC16), e o Construir da Implementação o seu .hex (o new_source e o run_process firmware do MCP)."],
  // (from a processor board's example, #5874: core/processor-board.js processorExampleText)
  [/^Single device project '(.+)' made from the example (\S+) for the (.+): its firmware (\S+)\.$/, "Projeto de dispositivo único '$1' criado a partir do exemplo $2 para a $3: o seu firmware $4."],
];
