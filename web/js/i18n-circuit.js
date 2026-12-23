// Portuguese strings of the digital circuit editor (web/js/circuit-editor.js, #3897; merged into the dictionary of i18n.js).
import { t } from './i18n.js';
export const CIRCUIT_PT = {
  // (Identify, #8232, a late dictionary's: its dialogs open after the start-up: web/js/board-identify-ui.js, Program's Use Another Board, Properties' USB serial)
  'Identify the Board': 'Identificar a Placa', 'Add a Board…': 'Acrescentar uma Placa…', 'Identify…': 'Identificar…', 'Show Sign': 'Mostrar Sinal',   // (not 'Signal', the noun's elsewhere: Sinal)
  'This One': 'Esta', 'Forget': 'Esquecer',
  'Use Another Board': 'Usar Outra Placa', 'Use This Board': 'Usar Esta Placa', 'any board of its kind': 'qualquer placa do seu tipo',
  'Use it, and store it as its board on this computer?': 'Usá-la, e guardá-la como a sua placa neste computador?',
  'Show Sign loads Silinx\'s identifying design into that board\'s FPGA (not its flash): program it again afterwards.': 'Mostrar Sinal carrega o desenho de identificação do Silinx na FPGA dessa placa (não na sua flash): programe-a de novo depois.',
  'Show Sign resets that board: its sketch starts again, its flash untouched.': 'Mostrar Sinal reinicia essa placa: o seu sketch arranca de novo, a sua flash intacta.',
  'Show Sign holds that board\'s PIC24 in reset a moment, then releases it: its program starts again (its LEDs and LCD restart), its flash untouched.': 'Mostrar Sinal mantém o PIC24 dessa placa em reset por um momento e depois liberta-o: o seu programa arranca de novo (os seus LEDs e LCD reiniciam), a sua flash intacta.',
  'Show Sign halts that board\'s program a few seconds to blink its LED, then runs it again: its flash untouched.': 'Mostrar Sinal para o programa dessa placa uns segundos para piscar o seu LED, e depois corre-o de novo: a sua flash intacta.',
  'its board told apart from another of the same kind, on this computer': 'a sua placa distinguida de outra do mesmo tipo, neste computador',
  'Which connected board is which: each gives a sign, the one chosen stored': 'Qual placa ligada é qual: cada uma dá um sinal, a escolhida é guardada',
  'Any board of its kind': 'Qualquer placa do seu tipo',
  // (the toolbar's Templates…, #7056: web/js/circuit-templates-ui.js)
  'Templates…': 'Modelos…', 'Insert a typical setup: a breadboard and its supply, switches and LEDs, a display, a counter…': 'Inserir uma configuração típica: uma breadboard e a sua alimentação, interruptores e LEDs, um display, um contador…',
  'Insert Template': 'Inserir Modelo', 'A typical setup, its parts and wires placed below what the circuit holds.': 'Uma configuração típica, as suas peças e fios colocados abaixo do que o circuito já tem.',
  // (the component view, #6590: web/js/circuit-components.js)
  'Components': 'Componentes', 'The bench as its boards and instruments, joined by their cables (again: its parts and wires)': 'A bancada como as suas placas e instrumentos, unidos pelos seus cabos (de novo: as suas peças e fios)',
  'Microcontroller': 'Microcontrolador', 'no top module yet': 'ainda sem módulo de topo', 'no firmware yet': 'ainda sem firmware',
  // New Source, the Design pane
  'Circuit': 'Circuito', 'Digital Electronic Circuit': 'Circuito Eletrónico Digital',
  // its schematic in the Design pane (#4069)
  'Generated from the circuit': 'Gerado a partir do circuito', 'Generated from the circuit, in its HDL logic form': 'Gerado a partir do circuito, na sua forma da lógica do HDL',
  // the Digital Electronic Circuit Wizard (#4061, core/circuit-templates.js)
  'Digital Electronic Circuit Wizard': 'Assistente de Circuito Eletrónico Digital', 'Circuit (module) name:': 'Nome do circuito (módulo):',
  'The wizard creates a digital electronic circuit from a typical setup: breadboards, their supply, switches and LEDs ready for your chips, or chips already wired to their switches, LEDs and display.': 'O assistente cria um circuito eletrónico digital a partir de uma configuração típica: placas de ensaio, a sua alimentação, interruptores e LEDs prontos para os seus chips, ou chips já ligados aos seus interruptores, LEDs e mostrador.',
  'The wizard creates a digital electronic circuit from a typical setup: breadboards, their supply, switches and LEDs ready for your chips, or chips already wired to their switches, LEDs and display; its HDL is generated from it.': 'O assistente cria um circuito eletrónico digital a partir de uma configuração típica: placas de ensaio, a sua alimentação, interruptores e LEDs prontos para os seus chips, ou chips já ligados aos seus interruptores, LEDs e mostrador; o seu HDL é gerado a partir dele.',
  'Breadboards and a supply': 'Placas de ensaio e uma fonte', 'Breadboards (N):': 'Placas de ensaio (N):', 'Size:': 'Tamanho:', 'Half (30 columns)': 'Meia (30 colunas)', 'Full (63 columns)': 'Inteira (63 colunas)',
  'N breadboards one under the other, the power supply on the first one\'s top rails; on every board the + rails joined and the − rails joined, and each board\'s rails to the next one\'s.': 'N placas de ensaio umas por baixo das outras, a fonte de alimentação nas linhas de cima da primeira; em cada placa as linhas + ligadas e as linhas − ligadas, e as linhas de cada placa às da seguinte.',
  'Switches and LEDs': 'Interruptores e LEDs', 'Switches (N):': 'Interruptores (N):', 'LEDs (M):': 'LEDs (M):',
  'A half breadboard and its supply, N logic switches in row a (their columns the inputs sw[0]…) and M LEDs in row h, their cathodes on the − rail (their anodes\' columns the outputs led[0]…): the chips go in between.': 'Meia placa de ensaio e a sua fonte, N interruptores lógicos na fila a (as suas colunas as entradas sw[0]…) e M LEDs na fila h, os cátodos na linha − (as colunas dos ânodos as saídas led[0]…): os chips vão no meio.',
  // its assemblies of ICs (#4164, core/circuit-assemblies.js)
  '7-segment display': 'Mostrador de 7 segmentos', 'Display:': 'Mostrador:', 'Common anode (7447)': 'Ânodo comum (7447)', 'Common cathode (7448)': 'Cátodo comum (7448)',
  'Four switches bcd[0]…bcd[3] into a BCD to 7-segment decoder and its display: a 7447 and a common anode display (its segments pulled up), or a 7448 and a common cathode one.': 'Quatro interruptores bcd[0]…bcd[3] num descodificador de BCD para 7 segmentos e no seu mostrador: um 7447 e um mostrador de ânodo comum (os seus segmentos com pull-up), ou um 7448 e um de cátodo comum.',
  'Counter with display': 'Contador com mostrador', 'Counter:': 'Contador:', '7490 (decade)': '7490 (década)', '74161 (4-bit binary)': '74161 (binário de 4 bits)', 'Clock (Hz):': 'Relógio (Hz):',
  'A clock into a counter, its count on a 7447 and a common anode display: a 7490 (counting 0 to 9, QA into CKB) or a 74161 (0 to 15). Press rst first: it clears the count.': 'Um relógio num contador, a sua contagem num 7447 e num mostrador de ânodo comum: um 7490 (contando de 0 a 9, QA em CKB) ou um 74161 (de 0 a 15). Carregue primeiro em rst: limpa a contagem.',
  '4-bit adder': 'Somador de 4 bits', 'Adder:': 'Somador:',
  'Eight switches a[0]…a[3] and b[0]…b[3] into a 4-bit adder (its carry in on −), its sum on the LEDs s[0]…s[3] and its carry out on cout.': 'Oito interruptores a[0]…a[3] e b[0]…b[3] num somador de 4 bits (o seu transporte de entrada em −), a sua soma nos LEDs s[0]…s[3] e o seu transporte de saída em cout.',
  'Gate test bench': 'Bancada de teste de portas', 'Gate IC:': 'CI de portas:', '7400 (NAND)': '7400 (NAND)', '7402 (NOR)': '7402 (NOR)', '7404 (NOT)': '7404 (NOT)', '7408 (AND)': '7408 (AND)', '7432 (OR)': '7432 (OR)', '7486 (XOR)': '7486 (XOR)',
  'A gate IC on the board, powered: each gate\'s inputs on switches a[k] (and b[k]), its output on an LED y[k].': 'Um CI de portas na placa, alimentado: as entradas de cada porta em interruptores a[k] (e b[k]), a sua saída num LED y[k].',
  'Comparator': 'Comparador',
  'Eight switches a[0]…a[3] and b[0]…b[3] into a 7485 (its cascading inputs: A=B high), the LEDs lt, eq and gt its outputs A<B, A=B and A>B.': 'Oito interruptores a[0]…a[3] e b[0]…b[3] num 7485 (as suas entradas de cascata: A=B a 1), os LEDs lt, eq e gt as suas saídas A<B, A=B e A>B.',
  'Decoder or multiplexer': 'Descodificador ou multiplexador', 'IC:': 'CI:', '74138 (3 to 8 decoder)': '74138 (descodificador de 3 para 8)', '74151 (8 to 1 multiplexer)': '74151 (multiplexador de 8 para 1)',
  'Three switches s[0]…s[2] into a 74138, enabled, its outputs active low on 8 LEDs from + (the one chosen lit); or into a 74151, its data inputs on the switches d[0]…d[7], its outputs Y and W on the LEDs y and w.': 'Três interruptores s[0]…s[2] num 74138, habilitado, as suas saídas ativas a 0 em 8 LEDs a partir de + (aceso o escolhido); ou num 74151, as suas entradas de dados nos interruptores d[0]…d[7], as suas saídas Y e W nos LEDs y e w.',
  'Shift register': 'Registo de deslocamento', 'Register:': 'Registo:', '74164 (8-bit)': '74164 (8 bits)', '74194 (4-bit universal)': '74194 (universal de 4 bits)',
  'A button clk as a manual clock, a button clr that clears it and a data switch din into a 74164 (8 LEDs q[0]…q[7]) or a 74194 shifting right (4 LEDs q[0]…q[3]).': 'Um botão clk como relógio manual, um botão clr que o limpa e um interruptor de dados din num 74164 (8 LEDs q[0]…q[7]) ou num 74194 a deslocar para a direita (4 LEDs q[0]…q[3]).',
  'Flip-flops': 'Flip-flops',
  'A 7474\'s first D flip-flop: a button clk, switches on d, pre_n and clr_n (both on: inactive), LEDs on q and qn; its second flip-flop\'s inputs tied.': 'O primeiro flip-flop D de um 7474: um botão clk, interruptores em d, pre_n e clr_n (ambos ligados: inativos), LEDs em q e qn; as entradas do seu segundo flip-flop fixas.',
  // toolbar
  'Wire': 'Fio', 'Show inside': 'Mostrar o interior', 'Wires': 'Fios',
  'Show what is inside the parts: the gates of each IC and its pins\' names, the strips of holes joined in each breadboard': 'Mostrar o interior das peças: as portas de cada CI e os nomes dos seus pinos, as tiras de furos ligados de cada placa de ensaio',
  // the ⋮ menu's Wires (#4080; its labels the schematic's, i18n-schematic.js)
  'Each wire a straight line from point to point': 'Cada fio uma linha reta de ponto a ponto', 'Each wire of horizontal and vertical segments': 'Cada fio de segmentos horizontais e verticais',
  'Each wire a smooth curve through its bends, as a jumper wire': 'Cada fio uma curva suave pelas suas dobras, como um fio de ligação',
  'Stop trying it out and go back to editing the circuit (Esc)': 'Parar de experimentar e voltar a editar o circuito (Esc)',
  'Draw a wire: click its start on a pin or a hole, then its end (the points between: where it goes through); it is made in the ⋮ menu\'s wire style, routed when Orthogonal (double click or Esc: end it there)': 'Desenhar um fio: clique no início, num pino ou num furo, e depois no fim (os pontos entre eles: por onde passa); é feito no estilo de fios do menu ⋮, encaminhado quando Ortogonal (duplo clique ou Esc: acaba aí)',
  'Turn the selection a quarter clockwise (R; Shift+R anticlockwise)': 'Rodar a seleção um quarto de volta no sentido dos ponteiros do relógio (R; Shift+R no sentido contrário)',
  // (a part turned the other way and mirrored, #8554: its menu and its Properties)
  'Rotate Left': 'Rodar para a esquerda', 'Mirror Horizontal': 'Espelhar na horizontal', 'Rotation': 'Rotação', 'Mirrored': 'Espelhada',
  // (several items selected, #7518: web/js/circuit-select.js)
  'Select and move (a box dragged on the background selects several items, Shift + click adds or takes off one; wheel to zoom)': 'Selecionar e mover (um retângulo arrastado no fundo seleciona vários objetos, Shift + clique junta ou tira um; roda para zoom)',
  'Check the circuit: short circuits, unpowered ICs, floating inputs, parts and wires that join nothing': 'Verificar o circuito: curto-circuitos, CIs sem alimentação, entradas no ar, peças e fios que não ligam nada',
  'Try it: click a switch to flip it, press a button to hold it; the LEDs and each pin\'s level show the circuit working': 'Experimentar: clique num interruptor para o mudar, carregue num botão para o manter premido; os LEDs e o nível de cada pino mostram o circuito a funcionar',
  'Start the simulation again from time 0': 'Recomeçar a simulação no instante 0',
  'ngspice': 'ngspice', 'Simulate the run so far again with ngspice, from time 0: one way (the digital outputs as Silinx simulated them); its voltmeters and oscilloscope channels in the console': 'Simular de novo com o ngspice o que já correu, desde o instante 0: num só sentido (as saídas digitais como o Silinx as simulou); os seus voltímetros e canais de osciloscópio na consola',
  'Moving or turning a part: its wires\' ends follow its pins and holes, or stay where they are (a breadboard always carries the parts on it)': 'Ao mover ou rodar uma peça: as pontas dos fios seguem os seus pinos e furos, ou ficam onde estão (uma placa de ensaio leva sempre as peças que tem)',
  // side panel
  'Parts': 'Peças', 'Search parts…': 'Procurar peças…', '☰ Parts': '☰ Peças', 'Show / hide the parts panel': 'Mostrar / esconder o painel das peças',
  'Collapse the Parts panel': 'Recolher o painel das peças', 'Expand the Parts panel': 'Expandir o painel das peças', 'Breadboards': 'Placas de ensaio', 'Power': 'Alimentação', 'Inputs': 'Entradas', 'Outputs': 'Saídas', 'Gates (74LS)': 'Portas (74LS)',
  'Label': 'Etiqueta', 'Colour': 'Cor', 'Gates (4000)': 'Portas (4000)', 'MSI (74LS, 4000)': 'MSI (74LS, 4000)', 'Sequential (74LS, 4000)': 'Sequenciais (74LS, 4000)',
  'On': 'Ligado', 'Levers on': 'Alavancas ligadas', 'Frequency (Hz)': 'Frequência (Hz)',
  'Implement in': 'Implementar em', 'Implement': 'Implementar',   // (a chip of the bench, #7196)
  'red': 'vermelho', 'green': 'verde', 'yellow': 'amarelo', 'blue': 'azul', 'white': 'branco', 'black': 'preto', 'orange': 'laranja', 'purple': 'roxo',
  // a part's details (#4126, core/circuit-part-info.js)
  // a project's KiCad parts (#4281)
  // the ⋮ menu's KiCad exports (#4282)
  'KiCad': 'KiCad', 'Export ICs as KiCad Symbols…': 'Exportar CIs como símbolos KiCad…', 'Export ICs as KiCad Symbols': 'Exportar CIs como símbolos KiCad',
  'Export Parts as KiCad Package…': 'Exportar peças como pacote KiCad…', 'Export Parts as KiCad Package': 'Exportar peças como pacote KiCad',
  'The library\'s ICs as a KiCad symbol library (.kicad_sym)': 'Os CIs da biblioteca como uma biblioteca de símbolos KiCad (.kicad_sym)',
  'The project\'s KiCad parts as a KiCad Plugin and Content Manager package (.zip)': 'As peças KiCad do projeto como um pacote do Plugin and Content Manager do KiCad (.zip)',
  'The library\'s ICs as a KiCad symbol library: each one a unit per gate and its supply\'s, its footprint a DIP, its behaviour in its properties (Silinx reads it back as that IC).': 'Os CIs da biblioteca como uma biblioteca de símbolos KiCad: cada um com uma unidade por porta e outra da alimentação, o footprint um DIP, o comportamento nas suas propriedades (o Silinx volta a lê-lo como esse CI).',
  'The project\'s parts only': 'Só as peças do projeto', 'Identifier:': 'Identificador:', 'Description:': 'Descrição:', 'Version:': 'Versão:',
  'KiCad parts (project)': 'Peças KiCad (projeto)', 'KiCad catalogue': 'Catálogo KiCad', 'Import KiCad Part…': 'Importar peça KiCad…', 'Import KiCad Part': 'Importar peça KiCad',
  'Pick a KiCad symbol library (.kicad_sym, KiCad 6 to 10), a footprint (.kicad_mod), a KiCad PCM package (.zip) or a .kicad_symdir folder: it is copied into the project\'s parts/ folder as KiCad wrote it.': 'Escolha uma biblioteca de símbolos KiCad (.kicad_sym, KiCad 6 a 10), um footprint (.kicad_mod), um pacote do PCM do KiCad (.zip) ou uma pasta .kicad_symdir: é copiado para a pasta parts/ do projeto tal como o KiCad o escreveu.',
  'or a folder:': 'ou uma pasta:',
  'File:': 'Ficheiro:', 'Source:': 'Origem:', 'Author:': 'Autor:', 'Licence:': 'Licença:', 'Symbol': 'Símbolo', 'Model': 'Modelo', 'It is': 'É',
  // Browse KiCad Libraries… (#4285)
  'Browse KiCad Libraries…': 'Explorar bibliotecas KiCad…', 'Browse KiCad Libraries': 'Explorar bibliotecas KiCad', 'Search libraries…': 'Procurar bibliotecas…',
  'Browse KiCad\'s own symbol libraries and the KiCad PCM\'s library packages': 'Explorar as bibliotecas de símbolos do próprio KiCad e os pacotes de bibliotecas do PCM do KiCad',
  'Library': 'Biblioteca', 'Version': 'Versão', 'Size': 'Tamanho',
  'KiCad\'s own symbol libraries and the KiCad Plugin and Content Manager\'s library packages, fetched by Silinx\'s server and kept for offline use. Each one has its own licence.': 'As bibliotecas de símbolos do próprio KiCad e os pacotes de bibliotecas do Plugin and Content Manager do KiCad, obtidos pelo servidor do Silinx e guardados para uso sem rede. Cada uma tem a sua própria licença.',
  'Tick the symbol libraries to import: their parts are the project\'s circuits\' parts, as KiCad wrote them.': 'Assinale as bibliotecas de símbolos a importar: as suas peças passam a ser peças dos circuitos do projeto, tal como o KiCad as escreveu.',
  'By its part number': 'Pela sua referência', 'Its model\'s': 'A do seu modelo', 'Drawn only (not simulated)': 'Só desenhada (não simulada)', 'Not a part': 'Não é uma peça',
  'Import a KiCad symbol library or footprint into the project\'s parts/ folder': 'Importar uma biblioteca de símbolos ou um footprint KiCad para a pasta parts/ do projeto',
  'HDL module': 'Módulo HDL', 'KiCad symbol': 'Símbolo KiCad', 'Part number': 'Referência', 'Datasheet': 'Folha de dados', 'Footprint': 'Footprint', 'Source': 'Origem', 'Author': 'Autor', 'Licence': 'Licença',
  'Drawn only: not simulated, its pins drive nothing.': 'Só desenhada: não é simulada, os seus pinos não conduzem nada.', 'not simulated': 'não simulado',
  // part packages (#6394)
  'Project parts': 'Peças do projeto', 'Project modules': 'Módulos do projeto', 'Your library': 'A sua biblioteca', 'Your Library': 'A sua biblioteca', 'Import Part…': 'Importar peça…', 'Import Part': 'Importar peça',
  'New Part…': 'Nova peça…', 'New Part': 'Nova peça', 'Edit Part…': 'Editar peça…', 'Edit Part': 'Editar peça', 'Export Part…': 'Exportar peça…',
  'Save to Your Library': 'Guardar na sua biblioteca', 'Remove from Your Library…': 'Remover da sua biblioteca…', 'Remove Part': 'Remover peça', 'Place Part': 'Colocar peça',
  'More actions on this part': 'Mais ações sobre esta peça', 'Into:': 'Para:',
  'Import a part package (.silinx-part.json) into the project or your library': 'Importar um pacote de peça (.silinx-part.json) para o projeto ou para a sua biblioteca',
  'Make a new part with its own behaviour in the project\'s parts/ folder': 'Criar uma peça nova, com o seu próprio comportamento, na pasta parts/ do projeto',
  'Pick a part package (.silinx-part.json): a part with its own behaviour, as data. It is checked, then copied.': 'Escolha um pacote de peça (.silinx-part.json): uma peça com o seu próprio comportamento, como dados. É verificado e depois copiado.',
  'The part\'s package, as in its .silinx-part.json: its pins, its footprint, its behaviour (drawn only, or a truth table). It is checked when it is saved.': 'O pacote da peça, como no seu .silinx-part.json: os pinos, o footprint, o comportamento (só desenhada, ou uma tabela de verdade). É verificado ao guardar.',
  'Part package': 'Pacote da peça', 'Revision': 'Revisão',
  // the parts catalogue (#6563)
  'Parts Catalogue…': 'Catálogo de peças…', 'Parts Catalogue': 'Catálogo de peças',
  'Silinx\'s online catalogue of parts: add one to the project or your library': 'O catálogo online de peças do Silinx: acrescente uma ao projeto ou à sua biblioteca',
  'Search: number, name, category…': 'Pesquisar: referência, nome, categoria…', 'Search the catalogue': 'Pesquisar no catálogo',
  'Pick a part: its info, then add it to the project or save it to your library.': 'Escolha uma peça: a sua informação; depois acrescente-a ao projeto ou guarde-a na sua biblioteca.',
  'Reading the part…': 'A ler a peça…', 'No part matches the search.': 'Nenhuma peça corresponde à pesquisa.',
  // the Part editor (#6394 phase 4)
  'Identity': 'Identificação', 'Category': 'Categoria',
  // the Part editor's state machine, module, drawing, Try it (#6394 phase 4c)
  'Reset active': 'Reset ativo', 'Reset is': 'O reset é',
  'State machine': 'Máquina de estados', 'Module of HDL': 'Módulo de HDL', 'Enumeration': 'Enumeração', 'Synchronous': 'Síncrono', 'Asynchronous': 'Assíncrono', 'Low': 'Baixo',
  '+ Transition': '+ Transição', 'Import Drawing…': 'Importar desenho…', 'Remove Drawing': 'Remover desenho',
  'Try the part alone: click an input pin to change its level, its outputs show theirs': 'Experimentar a peça sozinha: clique num pino de entrada para mudar o seu nível; as saídas mostram o seu',
  'Its body seen from above: an SVG of shapes only (no text, image, script or link), at most 16 KB': 'O seu corpo visto de cima: um SVG só de formas (sem texto, imagem, script nem ligação), no máximo 16 KB',
  'Its body drawn plain again': 'O seu corpo desenhado simples outra vez', 'Remove this state and its transitions': 'Remover este estado e as suas transições',
  'Remove this transition': 'Remover esta transição', 'Add a state, its outputs as the first one\'s': 'Acrescentar um estado, com as saídas do primeiro',
  'Add a transition from the first state to the second': 'Acrescentar uma transição do primeiro estado para o segundo',
  'The module\'s text: its ports the pins\' names in lower case, one bit each': 'O texto do módulo: os seus portos são os nomes dos pinos em minúsculas, um bit cada',
  // a part's link (#6394 phase 5)
  'Copy Part Link': 'Copiar ligação da peça', 'Add to Your Library': 'Acrescentar à sua biblioteca', 'Add to the Project': 'Acrescentar ao projeto', 'A Part from a Link': 'Uma peça de uma ligação',
  'This link gives a part with its own behaviour, as data: it was checked as an import checks it. Add it to your library, or to the open project?': 'Esta ligação dá uma peça com o seu próprio comportamento, como dados: foi verificada como uma importação a verifica. Acrescentá-la à sua biblioteca ou ao projeto aberto?',
  'Open a part\'s link: cancelled.': 'Abrir a ligação de uma peça: cancelado.',
  // the Part editor's bits and tests (#6394 phase 4b)
  'Remove this bit from the part': 'Remover este bit da peça', 'Remove this step': 'Remover este passo', 'Remove Bit': 'Remover bit',
  'Add a step: the inputs it sets, then the outputs it expects (A=1 B=0)': 'Acrescentar um passo: as entradas que põe e as saídas que espera (A=1 B=0)',
  'Anode': 'Ânodo', 'Cathode': 'Cátodo', 'Common': 'Comum', 'Common to': 'Comum a', 'Texts': 'Textos', 'End 1': 'Ponta 1', 'Wiper': 'Cursor', 'End 2': 'Ponta 2', 'Expect': 'Espera',
  'Serial display': 'Mostrador série', 'Baud rate': 'Débito (baud)', 'Lines': 'Linhas', 'Columns': 'Colunas',
  'Set': 'Põe', '+ Step': '+ Passo', 'Pins': 'Pinos', 'Slide switch': 'Interruptor deslizante', 'Button': 'Botão', 'Red': 'Vermelho', 'Green': 'Verde', 'Yellow': 'Amarelo', 'Blue': 'Azul', 'White': 'Branco',
  'Select a pin or a bit, drag a bit to move it': 'Selecionar um pino ou um bit; arrastar um bit para o mover',
  'A line each: its pins\' levels, = and its text (01=OPEN)': 'Uma linha cada: os níveis dos pinos, = e o seu texto (01=ABERTO)', 'More': 'Mais', 'Edit as JSON…': 'Editar como JSON…', 'Behaviour': 'Comportamento', 'Delay (ns)': 'Atraso (ns)', '+ Row': '+ Linha', 'Remove this row': 'Remover esta linha',
  'Add a row: its inputs (0, 1, - for either), its outputs (0, 1)': 'Acrescentar uma linha: as suas entradas (0, 1, - para qualquer um), as suas saídas (0, 1)',
  'Id:': 'Identificador:', 'Create': 'Criar', 'Drawn only': 'Só desenhada', 'Truth table': 'Tabela de verdade',
  'Input and output': 'Entrada e saída', 'Supply (VCC)': 'Alimentação (VCC)', 'Ground (GND)': 'Massa (GND)', 'Passive': 'Passivo', 'Not connected': 'Não ligado',
  'Its id: 2 to 32 lower-case letters, digits and single underscores, starting with a letter.': 'O seu identificador: 2 a 32 letras minúsculas, algarismos e sublinhados simples, a começar por uma letra.',
  'A new part with its own behaviour, in the project\'s parts/ folder: its id is its file\'s name. It opens in the Part editor.': 'Uma peça nova, com o seu próprio comportamento, na pasta parts/ do projeto: o seu identificador é o nome do seu ficheiro. Abre no editor de peças.',
  'Check the part: its pins, its footprint, its behaviour, as an import checks it': 'Verificar a peça: os seus pinos, o seu footprint, o seu comportamento, como a importação a verifica',
  'The part\'s package as its .silinx-part.json holds it, to read or change as text': 'O pacote da peça tal como o seu .silinx-part.json o guarda, para ler ou mudar como texto',
  'Drawn: its LEDs, displays, switches, buttons, texts and potentiometers work in Try it; it has no other logic.': 'Desenhada: os seus LEDs, mostradores, interruptores, botões, textos e potenciómetros funcionam no Experimentar; não tem outra lógica.',
  'Simulated by its truth table, in Try it and in the HDL.': 'Simulada pela sua tabela de verdade, no Experimentar e no HDL.',
  'Simulated by its state machine, in Try it and in the HDL.': 'Simulada pela sua máquina de estados, no Experimentar e no HDL.',
  'Simulated by its module of HDL, in Try it and in the HDL.': 'Simulada pelo seu módulo de HDL, no Experimentar e no HDL.',
  'Part info': 'Informação da peça', 'Chip': 'Circuito integrado', 'Family': 'Família', 'Package': 'Encapsulamento', 'Supply': 'Alimentação', 'Logic': 'Lógica',
  'Typical delay': 'Atraso típico', 'Open collector': 'Coletor aberto', 'An input left open': 'Uma entrada deixada no ar',
  'Reads 1 (a TTL input)': 'Lê 1 (uma entrada TTL)', 'Reads X (unknown): connect every CMOS input': 'Lê X (desconhecido): ligue todas as entradas CMOS',
  'input': 'entrada', 'output': 'saída', 'open-collector output': 'saída de coletor aberto', 'supply +5 V': 'alimentação +5 V', 'supply GND': 'alimentação GND',
  'not connected': 'não ligado', 'contact': 'contacto', 'weak output': 'saída fraca', 'switch terminal': 'terminal de interruptor', 'tip': 'ponta',
  // (a servo, #5347)
  "Its arm at the angle its signal's pulses ask for: 0.5 ms 0°, 2.5 ms 180°, every 20 ms (an Arduino's or an FPGA's PWM), moving at 60° in 0.1 s. Not a port of the HDL.":
    'O seu braço no ângulo que os impulsos do sinal pedem: 0,5 ms 0°, 2,5 ms 180°, a cada 20 ms (o PWM de um Arduino ou de uma FPGA), a mover-se 60° em 0,1 s. Não é um porto do HDL.',
  // (a temperature sensor, #5342)
  "Its temperature, set while trying it (its − and +, its Properties), read on I²C at 0x48 + A2..A0: 9 bits, 0.5 °C; its OS output (open drain) over TOS (80 °C) and under THYST (75 °C). Not a port of the HDL.":
    'A sua temperatura, escolhida ao experimentá-lo (o seu − e +, as suas Propriedades), lida por I²C em 0x48 + A2..A0: 9 bits, 0,5 °C; a sua saída OS (dreno aberto) acima de TOS (80 °C) e abaixo de THYST (75 °C). Não é um porto do HDL.',
  'Temperature (°C)': 'Temperatura (°C)',
  // (a character LCD, #5330)
  "Two lines of 16 characters, its HD44780 controller simulated: a write on E's falling edge, RS 0 a command, 1 a character; 8-bit or 4-bit (D7..D4) mode; off until its program turns it on. Not a port of the HDL.":
    'Duas linhas de 16 caracteres, o seu controlador HD44780 simulado: uma escrita no flanco descendente de E, RS a 0 um comando, a 1 um carácter; modo de 8 bits ou de 4 bits (D7..D4); apagado até o seu programa o ligar. Não é um porto do HDL.',
  // (a graphic OLED, #5336)
  "128 × 64 pixels, its SSD1306 controller simulated on I²C at 0x3C: a control byte, then commands or its display's bytes (8 pages of 128, bit 0 a page's top row); lit while on and its charge pump on. SCL and SDA need a pull-up each. Not a port of the HDL.":
    '128 × 64 píxeis, o seu controlador SSD1306 simulado em I²C no 0x3C: um byte de controlo, depois comandos ou os bytes do seu ecrã (8 páginas de 128, o bit 0 a linha de cima de uma página); aceso quando ligado e com a bomba de carga ligada. O SCL e o SDA precisam de um pull-up cada. Não é um porto do HDL.',
  // (the boards, #5215)
  "the board's pin": 'pino da placa', 'supply 3.3 V': 'alimentação 3,3 V', 'Boards': 'Placas', 'Chips': 'Chips', 'Shields': 'Shields', 'Cable': 'Cabo', 'Carries': 'Leva', 'Cable: click a board on the bench': 'Cabo: clique numa placa da bancada',
  // (a cable kept in the circuit view, #8552)
  'Cables are edited in the Components view: Components, on the toolbar': 'Os cabos editam-se na vista dos componentes: Componentes, na barra de ferramentas',
  "A shield placed on an Arduino Uno, its pins the Uno's header's: LEDs D1–D4 on D13, D12, D11, D10 (lit at 0); buttons S1–S3 on A1, A2, A3 (pulled up, 0 while pressed); the buzzer on D3 (sounding at 0); a four-digit display on two 74HC595s (data D8, clock D7, latch D4: the segments' byte, active low, then the digits' select, bits 0–3); a potentiometer on A0 (not read yet). Not a port of the HDL.":
    'Um shield colocado num Arduino Uno, os seus pinos os do header do Uno: LEDs D1–D4 em D13, D12, D11, D10 (acesos a 0); botões S1–S3 em A1, A2, A3 (com pull-up, a 0 enquanto premidos); o buzzer em D3 (soa a 0); um mostrador de quatro dígitos em dois 74HC595 (dados D8, relógio D7, latch D4: o byte dos segmentos, ativos a 0, depois a seleção dos dígitos, bits 0–3); um potenciómetro em A0 (ainda não lido). Não é um porto do HDL.',
  'Join two boards by a communication cable: click a board and choose its interface (a UART, an SPI, an I²C, a GPIO), then another board and one of that kind (Esc: none)': 'Ligar duas placas por um cabo de comunicação: clique numa placa e escolha a sua interface (uma UART, uma SPI, uma I²C, uma GPIO), depois noutra placa e numa desse tipo (Esc: nenhum)',
  "Its headers' pins, the board's (D0…D13, A0…A5; SDA and SCL are A4 and A5): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).":
    'Os pinos dos seus conectores, os da placa (D0…D13, A0…A5; SDA e SCL são A4 e A5): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu programa quando a bancada é experimentada (Experimentar).',
  "Its headers' pins, the board's (D0…D13, A0…A5; SDA and SCL are D2 and D3), and its ICSP header, where its SPI is (MISO, SCK, MOSI): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).":
    'Os pinos dos seus conectores, os da placa (D0…D13, A0…A5; SDA e SCL são D2 e D3), e o seu conector ICSP, onde está o seu SPI (MISO, SCK, MOSI): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu programa quando a bancada é experimentada (Experimentar).',
  "Its headers' pins, the board's (D0…D53, A0…A15; SDA and SCL are D20 and D21, which the board pulls up with 10 kΩ): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).":
    'Os pinos dos seus conectores, os da placa (D0…D53, A0…A15; SDA e SCL são D20 e D21, com pull-ups de 10 kΩ da placa): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu programa quando a bancada é experimentada (Experimentar).',
  "A DIP-30 that straddles a breadboard's channel, its pins the board's (D0…D13, A0…A7; A6 and A7 inputs only): its 5V, 3V3 and GND power the breadboard; its other pins are its program's when the bench is tried (Try it).":
    'Um DIP-30 que fica sobre o canal de uma placa de ensaio, os seus pinos os da placa (D0…D13, A0…A7; A6 e A7 só entradas): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu programa quando a bancada é experimentada (Experimentar).',
  "Its two headers' pins, 1 inch apart (one on each breadboard), the board's GPIOs (GPIO34…GPIO39 inputs only; the flash's SD0…SD3, CMD and CLK, and EN, not simulated): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).":
    'Os pinos dos seus dois conectores, a 1 polegada um do outro (um em cada placa de ensaio), os GPIO da placa (GPIO34…GPIO39 só entradas; os SD0…SD3, CMD e CLK da flash, e o EN, não simulados): os seus 5V, 3V3 e GND alimentam a placa de ensaio, as suas E/S a 3,3 V; os seus outros pinos são os do seu programa MicroPython quando a bancada é experimentada (Experimentar).',
  "Its two headers' pins, J1 and J3, 0.9 inch apart (it straddles a breadboard's channel), the board's GPIOs (GPIO0…GPIO10, GPIO20, GPIO21; GPIO20 and GPIO21 its UART0's RX and TX; GPIO18 and GPIO19 its USB's, and RST, not simulated): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).":
    'Os pinos dos seus dois conectores, J1 e J3, a 0,9 polegadas um do outro (atravessa o canal de uma placa de ensaio), os GPIO da placa (GPIO0…GPIO10, GPIO20, GPIO21; GPIO20 e GPIO21 o RX e o TX da sua UART0; GPIO18 e GPIO19 os da sua USB, e o RST, não simulados): os seus 5V, 3V3 e GND alimentam a placa de ensaio, as suas E/S a 3,3 V; os seus outros pinos são os do seu programa MicroPython quando a bancada é experimentada (Experimentar).',
  "Its two headers' pins, J1 and J3, 0.9 inch apart (it straddles a breadboard's channel), the board's GPIOs (GPIO0…GPIO21, GPIO35…GPIO48; GPIO43 and GPIO44 its UART0's TX and RX; RST not simulated): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).":
    'Os pinos dos seus dois conectores, J1 e J3, a 0,9 polegadas um do outro (atravessa o canal de uma placa de ensaio), os GPIO da placa (GPIO0…GPIO21, GPIO35…GPIO48; GPIO43 e GPIO44 o TX e o RX da sua UART0; o RST não simulado): os seus 5V, 3V3 e GND alimentam a placa de ensaio, as suas E/S a 3,3 V; os seus outros pinos são os do seu programa MicroPython quando a bancada é experimentada (Experimentar).',
  "Its edge connector's pins as a breakout has them, 0.1 inch apart (P0…P16, P19, P20; P0, P1 and P2 its rings): its 3V and GND power the breadboard, its I/O at 3.3 V; buttons A and B are P5 and P11 (0 while pressed), its display's columns P3, P4, P6, P7 and P10; its other pins are its MicroPython program's when the bench is tried (Try it).":
    'Os pinos do seu conector de bordo como uma placa de expansão os tem, a 0,1 polegada uns dos outros (P0…P16, P19, P20; P0, P1 e P2 os seus anéis): os seus 3V e GND alimentam a placa de ensaio, as suas E/S a 3,3 V; os botões A e B são P5 e P11 (0 enquanto premidos), as colunas do seu ecrã P3, P4, P6, P7 e P10; os seus outros pinos são do seu programa MicroPython quando a bancada é experimentada (Experimentar).',   // (#6646)
  "Its I/O pin access headers J46 and J48 (2x25), each hole a pin of the PIM's (P1…P100, as its silkscreen names them) and so of the PIC24FJ1024GB610's (P25 is RB10, P17 RA0…); a few not connected (MCLR, VDDCORE, ENVREG, PGC, PGD, SOSCI, SOSCO, X2OSC, +9V, VDD_PIM): its 5V, 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its program's when the bench is tried (Try it).": 'Os seus conectores de acesso aos pinos J46 e J48 (2x25), cada furo um pino do PIM (P1…P100, como a serigrafia os chama) e assim do PIC24FJ1024GB610 (P25 é RB10, P17 RA0…); alguns sem ligação (MCLR, VDDCORE, ENVREG, PGC, PGD, SOSCI, SOSCO, X2OSC, +9V, VDD_PIM): os seus 5V, 3V3 e GND alimentam a placa de ensaio, a sua E/S a 3,3 V; os outros pinos são do seu programa quando a bancada é experimentada (Experimentar).',
  "A DIP-40 that straddles a breadboard's channel, its pins the board's (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN and VSYS not simulated): its VBUS (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython or CircuitPython program's when the bench is tried (Try it).":
    'Um DIP-40 que atravessa o canal de uma placa de ensaio, os seus pinos os da placa (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN e VSYS não simulados): os seus VBUS (5 V), 3V3 e GND alimentam a placa de ensaio, as suas E/S a 3,3 V; os seus outros pinos são os do seu programa MicroPython ou CircuitPython quando a bancada é experimentada (Experimentar).',
  "A DIP-40 that straddles a breadboard's channel, its pins the board's (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN and VSYS not simulated): its VBUS (5 V), 3V3 and GND power the breadboard, its I/O at 3.3 V; its other pins are its MicroPython program's when the bench is tried (Try it).":
    'Um DIP-40 que atravessa o canal de uma placa de ensaio, os seus pinos os da placa (GP0…GP22, GP26…GP28; RUN, ADC_VREF, 3V3_EN e VSYS não simulados): os seus VBUS (5 V), 3V3 e GND alimentam a placa de ensaio, as suas E/S a 3,3 V; os seus outros pinos são os do seu programa MicroPython quando a bancada é experimentada (Experimentar).',
  "Its Pmod connectors' pins (JA1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores Pmod (JA1…, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  // (the Basys 3's, the Nexys A7's, the Arty Z7's, #6602)
  "Its Pmod connectors' pins (JA1…, JB1…, JC1…, the XADC's JXADC1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores Pmod (JA1…, JB1…, JC1…, o JXADC1… do XADC, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its Pmod connectors' pins (JA1…, JB1…, JC1…, JD1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores Pmod (JA1…, JB1…, JC1…, JD1…, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its Pmod connectors' pins (JA1…, JB1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores Pmod (JA1…, JB1…, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  // (the Nexys3's (the Nexys A7's text) and the Atlys's, #6607)
  "Its Pmod connector's pins (JA1…, its silkscreen's JB, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos do seu conector Pmod (JA1…, o JB da serigrafia, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  // (the Spartan-3 boards', #6610)
  "Its accessory headers' pins (J18_1…, J20_1…, the unfitted J19's J19_1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores de acessórios (J18_1…, J20_1…, J19_1… do J19 por montar, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its wings' pins (A0…A15, B0…B15, C0…C15, each its FPGA's package pin): its 5V, 3V3, 2V5 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos das suas wings (A0…A15, B0…B15, C0…C15, cada um com o pino do encapsulamento da FPGA): os seus 5V, 3V3, 2V5 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  'Its headers (J1, J2, J4) drawn, not pins of the part (its description does not have them): a board of the bench, its design its own.':
    'Os seus conectores (J1, J2, J4) desenhados, não pinos da peça (a sua descrição não os tem): uma placa da bancada, com o seu próprio projeto.',
  'Its expansion headers (A1, A2, B1) drawn, not pins of the part (its description does not have them): a board of the bench, its design its own.':
    'Os seus conectores de expansão (A1, A2, B1) desenhados, não pinos da peça (a sua descrição não os tem): uma placa da bancada, com o seu próprio projeto.',
  'Its headers (P1…P6) drawn, not pins of the part (its description does not place their pins): a board of the bench, its design its own.':
    'Os seus conectores (P1…P6) desenhados, não pinos da peça (a sua descrição não situa os seus pinos): uma placa da bancada, com o seu próprio projeto.',
  // (the Mimas V2's and the Cmod S6's, #6612)
  'Its headers (P6…P9) drawn, not pins of the part (its description does not place their pins): a board of the bench, its design its own.':
    'Os seus conectores (P6…P9) desenhados, não pinos da peça (a sua descrição não situa os seus pinos): uma placa da bancada, com o seu próprio projeto.',
  'Its DIP pins drawn, not pins of the part (its description does not have them): a board of the bench, its design its own.':
    'Os seus pinos DIP desenhados, não pinos da peça (a sua descrição não os tem): uma placa da bancada, com o seu próprio projeto.',
  // (the Cmod A7's DIP, #6636)
  "Its DIP pins (PIO1…PIO48, each its FPGA's package pin; 15 and 16 its analog inputs, not simulated) straddle a breadboard's channel; its VU (the USB's 5 V) and GND power the breadboard; its other pins are its design's when the bench is tried (Try it). Its Pmod JA drawn at its right end, not pins of the part.":
    'Os seus pinos DIP (PIO1…PIO48, cada um com o pino do encapsulamento da FPGA; 15 e 16 as suas entradas analógicas, não simuladas) atravessam o canal de uma placa de ensaio; os seus VU (os 5 V do USB) e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar). O seu Pmod JA desenhado na ponta direita, não pinos da peça.',
  // (the boards alone, #6617)
  "Its PMOD1A and PMOD1B pins (P1A1…, P1B1…, each its FPGA's pin; PMOD2 holds the snap-off part): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus PMOD1A e PMOD1B (P1A1…, P1B1…, cada um com o pino da FPGA; o PMOD2 tem a parte destacável): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its J1's pins (GP0…GP13 on its outer column, GN0…GN13 on its inner one, each its FPGA's ball; its supplies and J2 drawn, not pins): its other pins are its design's when the bench is tried (Try it).":
    'Os pinos do seu J1 (GP0…GP13 na coluna de fora, GN0…GN13 na de dentro, cada um com a bola da FPGA; as alimentações e o J2 desenhados, não pinos): os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its DIP-40's pins (P1_1…P1_20 along its top, P2_1…P2_20 along its bottom, each its FPGA's ball): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos do seu DIP-40 (P1_1…P1_20 em cima, P2_1…P2_20 em baixo, cada um com a bola da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its J6's and J8's pins whose balls its user guide gives (J6_3…, J8_3…; its other landings drawn, not pins): its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus J6 e J8 cujas bolas o seu guia dá (J6_3…, J8_3…; os outros furos desenhados, não pinos): os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its three Pmods' pins along its top edge (J8_1…J8_12, J5_1…J5_12, J6_1…J6_12: PMOD2, PMOD0 and PMOD1, pins 1–4 and 7–10 each its FPGA's ball): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus três Pmods na aresta superior (J8_1…J8_12, J5_1…J5_12, J6_1…J6_12: PMOD2, PMOD0 e PMOD1, os pinos 1–4 e 7–10 cada um com a bola da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over PMOD0 and PMOD1's pins 1–6 (J5, J6: its 3/3/2 bits of colour and its syncs); PMOD2's pins and PMOD1's 7–12 (J8, J6, each its FPGA's ball) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre PMOD0 e os pinos 1–6 de PMOD1 (J5, J6: os 3/3/2 bits de cor e os sincronismos); os pinos de PMOD2 e os 7–12 de PMOD1 (J8, J6, cada um com a bola da FPGA) são do seu projeto: os seus 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  "Its Raspberry Pi header JP5's pins (JP5_1…JP5_40, each its FPGA's ball) and its Pmods' (J17_1…J19_12): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos do seu conector Raspberry Pi JP5 (JP5_1…JP5_40, cada um com a bola da FPGA) e dos seus Pmods (J17_1…J19_12): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its J7's and J6's pins (J7_1…J7_24, J6_1…J6_24, each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus J7 e J6 (J7_1…J7_24, J6_1…J6_24, cada um com o pino da FPGA): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its J5's and J6's pins (J5_1…J5_20, J6_1…J6_20, each its FPGA's pin; J6_6, J6_7 and J6_15…J6_18 its LED0…LED5's): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus J5 e J6 (J5_1…J5_20, J6_1…J6_20, cada um com o pino da FPGA; J6_6, J6_7 e J6_15…J6_18 os dos seus LED0…LED5): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its P7's and P6's pins (P7_1…P7_22, P6_1…P6_22, each its FPGA's pin at its bank's voltage: 1.8 V, 2.5 V or 3.3 V; P7_5 its LED's; P6_22 and P7_22 its KEY2's and KEY1's): its 5V, 3V3 and GND power the breadboard, its 1V8 and 2V5 drawn, not pins; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus P7 e P6 (P7_1…P7_22, P6_1…P6_22, cada um com o pino da FPGA à tensão do seu banco: 1,8 V, 2,5 V ou 3,3 V; P7_5 o do seu LED; P6_22 e P7_22 os das suas KEY2 e KEY1): os seus 5V, 3V3 e GND alimentam a placa de ensaio, os seus 1V8 e 2V5 desenhados, não pinos; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over P7_1…P7_10 (its 3/3/2 bits of colour and its syncs); its other P7 and P6 pins (each its FPGA's pin) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre P7_1…P7_10 (os seus 3/3/2 bits de cor e os seus sincronismos); os outros pinos dos seus P7 e P6 (cada um com o pino da FPGA) são do seu projeto: os seus 5V, 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  "Its P5's and P4's pins (P5_1…P5_20, P4_1…P4_20, each its FPGA's pin at 3.3 V; P4_10…P4_12 its RGB LED's B, R and G; P4_15 its 27 MHz clock's; P4_20 and P5_20 its KEY_A's and KEY_B's): its 5V, 3V3 and GND power the breadboard, its BL702's BL_IO23, BL_IO26 and BL_IO27 drawn, not pins; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus P5 e P4 (P5_1…P5_20, P4_1…P4_20, cada um com o pino da FPGA a 3,3 V; P4_10…P4_12 os B, R e G do seu LED RGB; P4_15 o do seu relógio de 27 MHz; P4_20 e P5_20 os das suas KEY_A e KEY_B): os seus 5V, 3V3 e GND alimentam a placa de ensaio, os BL_IO23, BL_IO26 e BL_IO27 do seu BL702 desenhados, não pinos; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over P4_1…P4_9 and P4_13 (its 3/3/2 bits of colour and its syncs); its other P5 and P4 pins (each its FPGA's pin) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre P4_1…P4_9 e P4_13 (os seus 3/3/2 bits de cor e os seus sincronismos); os outros pinos dos seus P5 e P4 (cada um com o pino da FPGA) são do seu projeto: os seus 5V, 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  // (#6748)
  "Its Pmods' pins (J17A_1…J17A_12, J17B_1…J17B_12, each its FPGA's GPIO of bank NB; its GPIO bank connectors, 1.27 mm apart, drawn, not pins): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus Pmods (J17A_1…J17A_12, J17B_1…J17B_12, cada um com o GPIO da FPGA do banco NB; os conectores dos bancos de GPIO, a 1,27 mm, desenhados, não pinos): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  // (the Arty S7's and the EDGE Spartan 6's, #6750)
  "Its Pmod connectors' pins (JA1…, JB1…, JC1…, JD1…, each its FPGA's package pin; its shield headers drawn, not pins): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores Pmod (JA1…, JB1…, JC1…, JD1…, cada um com o pino do encapsulamento da FPGA; os conectores de shield desenhados, não pinos): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its J5's pins (J5_5…J5_20, its GPIO0…15, each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos do seu J5 (J5_5…J5_20, os seus GPIO0…15, cada um com o pino da FPGA): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  // (the + VGA boards', #6753)
  "Its PmodVGA over its PMOD1A and PMOD1B, its VGA screen's 3/3/2 bits of colour and its syncs: no pin of the part, its design's on the screen when the bench is tried (Try it).":
    'O seu PmodVGA sobre os seus PMOD1A e PMOD1B, os 3/3/2 bits de cor e os sincronismos do ecrã VGA: nenhum pino da peça, o seu projeto no ecrã quando a bancada é experimentada (Experimentar).',
  "Its VGA board over J1's rows GP0…GP7 and GN0…GN7 (its 3/3/2 bits of colour and its syncs); its other J1 pins (GP8…GP13, GN8…GN13, each its FPGA's ball) are its design's when the bench is tried (Try it).":
    'A sua placa VGA sobre as linhas GP0…GP7 e GN0…GN7 do J1 (os 3/3/2 bits de cor e os sincronismos); os outros pinos do J1 (GP8…GP13, GN8…GN13, cada um com a bola da FPGA) são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over P2_7…P2_16 (its 3/3/2 bits of colour and its syncs); its other DIP-40 pins (P1_1…P1_20, P2_1…P2_6, P2_17…P2_20) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre P2_7…P2_16 (os 3/3/2 bits de cor e os sincronismos); os outros pinos do DIP-40 (P1_1…P1_20, P2_1…P2_6, P2_17…P2_20) são do seu projeto: os seus 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  "Its VGA board over J8_3…J8_14 (its 3/3/2 bits of colour and its syncs); its other J6 and J8 pins whose balls its user guide gives are its design's when the bench is tried (Try it).":
    'A sua placa VGA sobre J8_3…J8_14 (os 3/3/2 bits de cor e os sincronismos); os outros pinos dos seus J6 e J8 cujas bolas o seu guia dá são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over PMOD0 and PMOD1 (J17, J18: its 3/3/2 bits of colour and its syncs); its other JP5 and Pmod pins (each its FPGA's ball) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre PMOD0 e PMOD1 (J17, J18: os 3/3/2 bits de cor e os sincronismos); os outros pinos do JP5 e dos Pmods (cada um com a bola da FPGA) são do seu projeto: os seus 5V, 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  "Its VGA board over J7_1…J7_10 (its 3/3/2 bits of colour and its syncs); its other J7 and J6 pins (each its FPGA's pin) are its design's: its 5V, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre J7_1…J7_10 (os 3/3/2 bits de cor e os sincronismos); os outros pinos dos seus J7 e J6 (cada um com o pino da FPGA) são do seu projeto: os seus 5V, 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  // (the Terasic boards, #6755)
  "Its GPIO header's pins (JP1_1…JP1_40) and its Arduino header's (D0…D13, SCL, SDA, RESET; its analog inputs drawn, not pins), each its FPGA's pin: its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos do seu conector GPIO (JP1_1…JP1_40) e do seu conector Arduino (D0…D13, SCL, SDA, RESET; as entradas analógicas desenhadas, não pinos), cada um com o pino da FPGA: os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its GPIO headers' pins (JP1_1…JP1_40, its GPIO 0; JP2_1…JP2_40, its GPIO 1; each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores GPIO (JP1_1…JP1_40, o GPIO 0; JP2_1…JP2_40, o GPIO 1; cada um com o pino da FPGA): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its GPIO headers' pins (JP1_1…JP1_40, JP2_1…JP2_40, JP3_1…JP3_26, each its FPGA's pin, its GPIO_*_IN inputs only; JP3's analog inputs drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores GPIO (JP1_1…JP1_40, JP2_1…JP2_40, JP3_1…JP3_26, cada um com o pino da FPGA, os GPIO_*_IN só entradas; as entradas analógicas do JP3 desenhadas, não pinos): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  // (the Terasic boards', #6758)
  "Its GPIO headers' pins (JP1_1…JP1_40, JP2_1…JP2_40, each its FPGA's pin): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores GPIO (JP1_1…JP1_40, JP2_1…JP2_40, cada um com o pino da FPGA): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its GPIO headers' pins (JP1_1…JP1_40, JP7_1…JP7_40) and its Arduino header's (IO0…IO15, RESET; its analog pins, the ADC's, drawn, not pins), each its FPGA's pin: its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores GPIO (JP1_1…JP1_40, JP7_1…JP7_40) e do seu conector Arduino (IO0…IO15, RESET; os pinos analógicos, do ADC, desenhados, não pinos), cada um com o pino da FPGA: os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its GPIO header's pins (JP5_1…JP5_40, each its FPGA's pin; its HSMC connector drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos do seu conector GPIO (JP5_1…JP5_40, cada um com o pino da FPGA; o conector HSMC desenhado, não pinos): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "A Feather board that straddles a breadboard's channel, its pins its headers' as its silkscreen names them (J2's A0…A5, SCK, MOSI, MISO, 0, 1; J1's 13…5, SCL, SDA; each its FPGA's ball; VBAT, EN, RST and AREF drawn, not pins): its VUSB, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Uma placa Feather que fica sobre o canal de uma placa de ensaio, os seus pinos os dos seus headers com os nomes da sua serigrafia (A0…A5, SCK, MOSI, MISO, 0, 1 do J2; 13…5, SCL, SDA do J1; cada um com a esfera da FPGA; VBAT, EN, RST e AREF desenhados, não pinos): os seus VUSB, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over J2's A0…A5, SCK, MOSI, MISO and 0 (its 3/3/2 bits of colour and its syncs); its other J2 and J1 pins (each its FPGA's ball) are its design's: its VUSB, 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre A0…A5, SCK, MOSI, MISO e 0 do J2 (os 3/3/2 bits de cor e os sincronismos); os outros pinos dos seus J2 e J1 (cada um com a esfera da FPGA) são do seu projeto: os seus VUSB, 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  "Its extension board's headers P2…P6 (2 x 15, P2_1…P6_30 as a ribbon cable's, pin 1 the square pad; each its FPGA's ball; P1, the Ethernet's, drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os conectores P2…P6 da sua placa de extensão (2 x 15, P2_1…P6_30 como os de um cabo plano, o pino 1 o quadrado; cada um com a esfera da FPGA; P1, o da Ethernet, desenhado, não pinos): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  // (#6902: the Tang Primer Docks)
  "Its Dock's four Pmods (PMOD0_1…PMOD3_12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os quatro Pmods da sua Dock (PMOD0_1…PMOD3_12, os pinos 1–4 e 7–10 cada um com a esfera da FPGA, 5 e 11 GND, 6 e 12 3V3): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over Pmod 2's pins 7…10 and Pmod 3 (its 3/3/2 bits of colour and its syncs); its other Pmod pins (each its FPGA's ball) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre os pinos 7…10 do Pmod 2 e o Pmod 3 (os 3/3/2 bits de cor e os sincronismos); os outros pinos dos seus Pmods (cada um com a esfera da FPGA) são do seu projeto: os seus 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  "Its Dock's 40-pin header J3 (J3_1…J3_40, each its FPGA's ball; 11 and 12 drawn, not pins) and its Pmods J4, J5, J6 (J4_1…J6_12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'O conector de 40 pinos J3 da sua Dock (J3_1…J3_40, cada um com a esfera da FPGA; 11 e 12 desenhados, não pinos) e os seus Pmods J4, J5, J6 (J4_1…J6_12, os pinos 1–4 e 7–10 cada um com a esfera da FPGA, 5 e 11 GND, 6 e 12 3V3): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over J6's pins 7…10 and J3's 1…6 (its 3/3/2 bits of colour and its syncs); its other pins (each its FPGA's ball) are its design's: its 3V3 and GND power the breadboard; its design drives the others when the bench is tried (Try it).":
    'A sua placa VGA sobre os pinos 7…10 do J6 e 1…6 do J3 (os 3/3/2 bits de cor e os sincronismos); os outros pinos (cada um com a esfera da FPGA) são do seu projeto: os seus 3V3 e GND alimentam a placa de ensaio; o seu projeto comanda os outros quando a bancada é experimentada (Experimentar).',
  // (#6883: RealDigital's boards)
  "Its Pmod+ headers' Pmods JA, JB (its left edge) and JC, JD (its right edge) (JA1…JD12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3; the rows between them drawn, not pins): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os Pmods JA, JB (no seu lado esquerdo) e JC, JD (no direito) dos seus conectores Pmod+ (JA1…JD12, os pinos 1–4 e 7–10 cada um com a esfera da FPGA, 5 e 11 GND, 6 e 12 3V3; as filas entre eles desenhadas, não pinos): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its Pmod+ header's Pmods JA and JB (JA1…JB12, pins 1–4 and 7–10 each its FPGA's ball, 5 and 11 GND, 6 and 12 3V3) and the 6 pins between them (JAB_0…JAB_5, each its FPGA's ball): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os Pmods JA e JB do seu conector Pmod+ (JA1…JB12, os pinos 1–4 e 7–10 cada um com a esfera da FPGA, 5 e 11 GND, 6 e 12 3V3) e os 6 pinos entre eles (JAB_0…JAB_5, cada um com a esfera da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "A DIP-48 that straddles a breadboard's channel, its pins its headers' (J2_1…J2_24, J3_1…J3_24, each its FPGA's pin; VIO, RST, DONE, the flash's SS, SCK, SI, SO and the oscillator's 12M drawn, not pins): its 5V, 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Um DIP-48 que fica sobre o canal de uma placa de ensaio, os seus pinos os dos seus headers (J2_1…J2_24, J3_1…J3_24, cada um com o pino da FPGA; VIO, RST, DONE, os SS, SCK, SI, SO da flash e o 12M do oscilador desenhados, não pinos): os seus 5V, 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  "Its VGA board over its Pmods J17A and J17B, its VGA screen's 3/3/2 bits of colour and its syncs: no pin of the part, its design's on the screen when the bench is tried (Try it).":
    'A sua placa VGA sobre os seus Pmods J17A e J17B, os 3/3/2 bits de cor e os sincronismos do ecrã VGA: nenhum pino da peça, o seu projeto no ecrã quando a bancada é experimentada (Experimentar).',
  // (the Zybo Z7's, #6433)
  "Its Pmod connectors' pins (JE1…, JD1…, JC1…, the XADC's JA1…, each its FPGA's package pin): its 3V3 and GND power the breadboard; its other pins are its design's when the bench is tried (Try it).":
    'Os pinos dos seus conectores Pmod (JE1…, JD1…, JC1…, o JA1… do XADC, cada um com o pino do encapsulamento da FPGA): os seus 3V3 e GND alimentam a placa de ensaio; os outros pinos são do seu projeto quando a bancada é experimentada (Experimentar).',
  'Plug the parts into its holes: the five holes a–e of a column are joined, and f–j; each rail along its edges is joined along the board, for +5 V and GND.':
    'Encaixe as peças nos seus furos: os cinco furos a–e de uma coluna estão ligados, e f–j; cada linha ao longo das suas margens está ligada ao longo da placa, para +5 V e GND.',
  'Plug the parts into its holes: the five holes a–e of a column are joined, and f–j; each rail along its edges is joined along half the board, cut in the middle.':
    'Encaixe as peças nos seus furos: os cinco furos a–e de uma coluna estão ligados, e f–j; cada linha ao longo das suas margens está ligada ao longo de metade da placa, cortada ao meio.',
  'Gives +5 V (a logic 1) on its + terminal and GND (a logic 0) on its − terminal: wire them to the breadboard\'s rails.':
    'Dá +5 V (um 1 lógico) no seu terminal + e GND (um 0 lógico) no seu terminal −: ligue-os às linhas de alimentação da placa de ensaio.',
  'Drives its output to 1 or 0, as it is set: click it while trying the circuit. An input of the HDL.':
    'Põe a sua saída a 1 ou a 0, conforme a posição: clique nele ao experimentar o circuito. Uma entrada do HDL.',
  'Joins its two pins while it is pressed (momentary, normally open): with a pull-up or a pull-down, it gives a 0 or a 1. An input of the HDL.':
    'Liga os seus dois pinos enquanto está premido (momentâneo, normalmente aberto): com um pull-up ou um pull-down, dá um 0 ou um 1. Uma entrada do HDL.',
  'Joins its middle pin C to A or to B, as it is set. An input of the HDL.': 'Liga o seu pino do meio C a A ou a B, conforme a posição. Uma entrada do HDL.',
  // a buzzer (#5454, core/circuit-buzzer.js)
  'Buzzer (active, 5 V)': 'Besouro (ativo, 5 V)',
  'An active buzzer: its + at 1 and its − at 0, it sounds at its own tone (about 2.3 kHz); a square wave on its + (an Arduino\'s tone(), a PWM, an FPGA\'s divider) and it sounds at that wave\'s frequency; at 0 it is silent. Not a port of the HDL.':
    'Um besouro ativo: com o + a 1 e o − a 0, soa no seu próprio tom (cerca de 2,3 kHz); com uma onda quadrada no + (o tone() de um Arduino, um PWM, um divisor numa FPGA), soa na frequência dessa onda; a 0 fica em silêncio. Não é um porto do HDL.',
  // an ultrasonic range sensor (#5456, core/circuit-sonar.js)
  'Ultrasonic range sensor (HC-SR04)': 'Sensor de distância ultrassónico (HC-SR04)',
  'Distance (cm)': 'Distância (cm)',
  'An ultrasonic range sensor: a pulse of 10 µs or more on Trig and, about 0.46 ms after it ends, Echo is at 1 for as long as the sound takes to reach the object and come back, 58 µs a centimetre (2 to 400 cm; 38 ms out of its range). The object\'s distance is set while trying it (its − and +), as saved in its properties. Not a port of the HDL.':
    'Um sensor de distância ultrassónico: um impulso de 10 µs ou mais no Trig e, cerca de 0,46 ms depois de acabar, o Echo fica a 1 durante o tempo que o som leva a chegar ao objeto e a voltar, 58 µs por centímetro (2 a 400 cm; 38 ms fora do seu alcance). A distância do objeto define-se ao experimentá-lo (o seu − e +), como guardada nas suas propriedades. Não é um porto do HDL.',
  // the temperature and humidity sensors (#5470, core/circuit-dht.js)
  'Temperature and humidity sensor (DHT11)': 'Sensor de temperatura e humidade (DHT11)',
  'Temperature and humidity sensor (DHT22)': 'Sensor de temperatura e humidade (DHT22)',
  'Humidity (%)': 'Humidade (%)',
  // (the analog parts, #5382)
  // (an oscilloscope, #5383)
  'Oscilloscope': 'Osciloscópio', 'Time base (per division)': 'Base de tempo (por divisão)', 'Trigger source': 'Fonte do disparo',
  'Trigger edge': 'Flanco do disparo', 'Trigger level (V)': 'Nível do disparo (V)', 'Trigger mode': 'Modo do disparo', 'Rising': 'Ascendente', 'Falling': 'Descendente',
  'Auto': 'Automático', 'Normal': 'Normal', 'Single': 'Único', 'Waiting for the trigger': 'À espera do disparo',
  // (its front panel's legends and keys' tips, #6803)
  'HORIZONTAL': 'HORIZONTAL', 'VERTICAL': 'VERTICAL', 'TRIG SOURCE': 'FONTE DISP.', 'SLOPE': 'FLANCO', 'TRIG LEVEL': 'NÍVEL DISP.', 'TRIG MODE': 'MODO DISP.',
  'AUTO': 'AUTO', 'NORMAL': 'NORMAL', 'SINGLE': 'ÚNICO', 'DUTY': 'CICLO',
  'Time base: less time a division (a faster sweep)': 'Base de tempo: menos tempo por divisão (um varrimento mais rápido)',
  'Time base: more time a division (a slower sweep)': 'Base de tempo: mais tempo por divisão (um varrimento mais lento)',
  // (a row a channel, #8799: its key, its scale, its position)
  'POSITION': 'POSIÇÃO', 'CH1 scale (per division)': 'Escala do CH1 (por divisão)', 'CH2 scale (per division)': 'Escala do CH2 (por divisão)',
  'CH1 on': 'CH1 ligado', 'CH2 on': 'CH2 ligado', 'CH1 position (divisions)': 'Posição do CH1 (divisões)', 'CH2 position (divisions)': 'Posição do CH2 (divisões)',
  'CH1\'s scale: fewer volts a division (a taller trace)': 'Escala do CH1: menos volts por divisão (um traço mais alto)',
  'CH1\'s scale: more volts a division (a shorter trace)': 'Escala do CH1: mais volts por divisão (um traço mais baixo)',
  'CH2\'s scale: fewer volts a division (a taller trace)': 'Escala do CH2: menos volts por divisão (um traço mais alto)',
  'CH2\'s scale: more volts a division (a shorter trace)': 'Escala do CH2: mais volts por divisão (um traço mais baixo)',
  'CH1 on or off (lit while it is on)': 'CH1 ligado ou desligado (aceso enquanto está ligado)', 'CH2 on or off (lit while it is on)': 'CH2 ligado ou desligado (aceso enquanto está ligado)',
  'CH1\'s position: half a division lower': 'Posição do CH1: meia divisão mais abaixo', 'CH1\'s position: half a division higher': 'Posição do CH1: meia divisão mais acima',
  'CH2\'s position: half a division lower': 'Posição do CH2: meia divisão mais abaixo', 'CH2\'s position: half a division higher': 'Posição do CH2: meia divisão mais acima',
  'Trigger source: the channel whose edge starts the screen, CH1 or CH2': 'Fonte do disparo: o canal cujo flanco começa o ecrã, CH1 ou CH2',
  'Trigger slope: its source\'s rising (↑) or falling (↓) edge': 'Flanco do disparo: o flanco ascendente (↑) ou descendente (↓) da sua fonte',
  'Trigger level: 0.1 V lower': 'Nível do disparo: 0,1 V mais baixo', 'Trigger level: 0.1 V higher': 'Nível do disparo: 0,1 V mais alto',
  'Trigger mode: AUTO sweeps without a trigger, NORMAL waits for one, SINGLE keeps the first (a click arms it again)': 'Modo do disparo: AUTO varre sem disparo, NORMAL espera por um, ÚNICO guarda o primeiro (um clique arma-o de novo)',
  'Cursors: a click on the screen sets A, then B: the time between them and each channel\'s volts at them': 'Cursores: um clique no ecrã põe o A, depois o B: o tempo entre eles e os volts de cada canal neles',
  'Duty cycle: 5 % less (a click while trying it)': 'Ciclo de trabalho: menos 5 % (um clique ao experimentar)',
  'Duty cycle: 5 % more (a click while trying it)': 'Ciclo de trabalho: mais 5 % (um clique ao experimentar)',
  'Two channels, CH1 and CH2, each the voltage of the net its lead touches against GND, drawn against time while trying the circuit: from its trigger (its source\'s edge through its level; auto shows the last screen without one, normal waits for one, single keeps the first), over its time base and each channel\'s scale (each its − and +), each channel on or off and moved up or down (its key, its ▼ and ▲): on the bench its settings, while trying it the run\'s view. A click on its screen sets a cursor, then a second: their Δt. Under it, each channel\'s frequency, period, duty cycle, Vpp and mean. Not a port of the HDL.': 'Dois canais, CH1 e CH2, cada um a tensão da rede em que toca a sua ponta em relação a GND, desenhada ao longo do tempo ao experimentar o circuito: a partir do seu disparo (o flanco da sua fonte através do seu nível; automático mostra o último ecrã sem ele, normal espera por um, único guarda o primeiro), na sua base de tempo e na escala de cada canal (cada uma com o seu − e +), cada canal ligado ou desligado e subido ou descido (a sua tecla, o seu ▼ e ▲): na bancada as suas definições, ao experimentar a vista da execução. Um clique no seu ecrã põe um cursor, depois um segundo: o seu Δt. Por baixo, a frequência, o período, o ciclo de trabalho, o Vpp e a média de cada canal. Não é um porto do HDL.',
  // (a generator, a comparator, the DAC and ADC Pmods, #5384)
  'Function generator': 'Gerador de funções', 'Dual comparator (LM393)': 'Comparador duplo (LM393)', 'Pmod DA2 (two 12-bit DACs, SPI)': 'Pmod DA2 (dois DACs de 12 bits, SPI)',
  'Pmod AD1 (two 12-bit ADCs, SPI)': 'Pmod AD1 (dois ADCs de 12 bits, SPI)', 'High level (V)': 'Nível alto (V)', 'Low level (V)': 'Nível baixo (V)',
  'Duty cycle (%)': 'Ciclo de trabalho (%)', 'Wave': 'Onda', 'square': 'quadrada', 'sine': 'sinusoide', 'triangle': 'triângulo',
  'A bench function generator: a square wave (its duty cycle: a PWM, turned while trying it, its − and +), a sine or a triangle, between its low and high levels at its frequency (its Properties), on OUT through 50 Ω; its COM is earthed, the circuit\'s GND. Through a resistor into a capacitor, a PWM\'s mean: a simple DAC. Not a port of the HDL.': 'Um gerador de funções de bancada: uma onda quadrada (o seu ciclo de trabalho: um PWM, mudado ao experimentar, o seu − e +), uma sinusoide ou um triângulo, entre os seus níveis baixo e alto à sua frequência (as suas Propriedades), em OUT através de 50 Ω; o seu COM está à terra, o GND do circuito. Através de uma resistência para um condensador, a média de um PWM: um DAC simples. Não é um porto do HDL.',
  'Two comparators (DIP-8): each output, open collector (put a pull-up on it), is off while its IN+ is above its IN−, else low, 300 ns later; powered by VCC and GND. A sine on IN+ and a divider on IN−: a square wave. Not in the HDL.': 'Dois comparadores (DIP-8): cada saída, de coletor aberto (ponha-lhe um pull-up), está desligada enquanto o seu IN+ está acima do seu IN−, senão a 0, 300 ns depois; alimentados por VCC e GND. Uma sinusoide em IN+ e um divisor em IN−: uma onda quadrada. Não está no HDL.',
  'Digilent\'s Pmod DA2: two 12-bit DACs (DAC121S101) on SPI, J1 a Pmod\'s pins (SYNC, DINA, DINB, SCLK, GND, VCC), J2 their outputs (VOUTA, VOUTB, GND). SYNC low, 16 bits on SCLK\'s falling edges, MSB first (2 ignored, 2 of power-down, 12 of the code): VOUT = VCC × code / 4096 (3.3 V on a board\'s Pmod connector). Not in the HDL.': 'O Pmod DA2 da Digilent: dois DACs de 12 bits (DAC121S101) em SPI, J1 os pinos de um Pmod (SYNC, DINA, DINB, SCLK, GND, VCC), J2 as suas saídas (VOUTA, VOUTB, GND). SYNC a 0, 16 bits nos flancos descendentes de SCLK, o mais significativo primeiro (2 ignorados, 2 de desligar, 12 do código): VOUT = VCC × código / 4096 (3,3 V no conector Pmod de uma placa). Não está no HDL.',
  'Digilent\'s Pmod AD1: two 12-bit ADCs (AD7476A) on SPI, J1 a Pmod\'s pins (CS, D0, D1, SCK, GND, VCC), J2 their inputs (A0, GND, A1). CS falling samples A0 and A1; D0 and D1 put out 4 zeros and the 12 bits of the code, MSB first, one on each of SCK\'s falling edges: code = VIN × 4096 / VCC. Not in the HDL.': 'O Pmod AD1 da Digilent: dois ADCs de 12 bits (AD7476A) em SPI, J1 os pinos de um Pmod (CS, D0, D1, SCK, GND, VCC), J2 as suas entradas (A0, GND, A1). CS a descer amostra A0 e A1; D0 e D1 dão 4 zeros e os 12 bits do código, o mais significativo primeiro, um em cada flanco descendente de SCK: código = VIN × 4096 / VCC. Não está no HDL.',
  'Analog': 'Analógico', 'Light-dependent resistor (LDR)': 'Resistência dependente da luz (LDR)',
  'Thermistor (NTC, 10 kΩ)': 'Termístor (NTC, 10 kΩ)', 'Diode (1N4148)': 'Díodo (1N4148)', 'Voltmeter': 'Voltímetro', 'terminal': 'terminal',
  'Resistance (Ω)': 'Resistência (Ω)', 'Capacitance (F)': 'Capacidade (F)', 'Position (%)': 'Posição (%)', 'Light (lux)': 'Luz (lux)',
  'Limits the current between its two leads: I = V / R (Ohm\'s law). On a circuit with an analog part, every voltage and current is solved; in the HDL, a resistor from a rail is a pull-up or a pull-down, one between two nets joins them. Not a port of the HDL.': 'Limita a corrente entre os seus dois terminais: I = V / R (lei de Ohm). Num circuito com uma peça analógica, todas as tensões e correntes são calculadas; no HDL, uma resistência de uma linha de alimentação é um pull-up ou um pull-down, uma entre duas redes liga-as. Não é um porto do HDL.',
  'Holds a charge: its voltage changes as its current charges it, I = C dV/dt (through a resistor, an exponential with the time constant RC). Not in the HDL.': 'Guarda uma carga: a sua tensão muda à medida que a sua corrente o carrega, I = C dV/dt (através de uma resistência, uma exponencial com a constante de tempo RC). Não está no HDL.',
  'A resistor with a wiper W between its ends 1 and 3: its position (0 to 100 %, set while trying it: its − and +) divides its resistance, the wiper\'s voltage between its ends\'. Not a port of the HDL.': 'Uma resistência com um cursor W entre os seus extremos 1 e 3: a sua posição (0 a 100 %, definida ao experimentar: o seu − e +) divide a sua resistência, a tensão do cursor entre as dos seus extremos. Não é um porto do HDL.',
  'A light-dependent resistor (GL5528): about 10 kΩ at 10 lux, less with more light, 1 MΩ in the dark. The light (lux) is set while trying it (its − and +). With a resistor, a voltage divider that a Schmitt-trigger input or an ADC reads. Not a port of the HDL.': 'Uma resistência dependente da luz (GL5528): cerca de 10 kΩ a 10 lux, menos com mais luz, 1 MΩ no escuro. A luz (lux) é definida ao experimentar (o seu − e +). Com uma resistência, um divisor de tensão que uma entrada Schmitt-trigger ou um ADC lê. Não é um porto do HDL.',
  'An NTC thermistor, 10 kΩ at 25 °C (B = 3950 K): less resistance as it warms. Its temperature is set while trying it (its − and +). With a resistor, a voltage divider that an ADC reads. Not a port of the HDL.': 'Um termístor NTC, 10 kΩ a 25 °C (B = 3950 K): menos resistência à medida que aquece. A sua temperatura é definida ao experimentar (o seu − e +). Com uma resistência, um divisor de tensão que um ADC lê. Não é um porto do HDL.',
  'A silicon diode (1N4148): it conducts from its anode A to its cathode K (about 0.6 V across it), not the other way. Not in the HDL.': 'Um díodo de silício (1N4148): conduz do seu ânodo A para o seu cátodo K (cerca de 0,6 V aos seus terminais), não no outro sentido. Não está no HDL.',
  'Shows the voltage of its + lead against its COM lead, and draws no current. On a circuit with no analog part, a net\'s level as the volts of what drives it (a 74LS output\'s 1 at 3.4 V). Not a port of the HDL.': 'Mostra a tensão do seu terminal + em relação ao seu terminal COM, e não consome corrente. Num circuito sem peças analógicas, o nível de uma rede como os volts do que a conduz (o 1 de uma saída 74LS a 3,4 V). Não é um porto do HDL.',
  'A temperature and humidity sensor on one wire, its DATA open drain (a pull-up on it, 10 kΩ): the host holds DATA low 18 ms or more and releases it; it answers 80 µs low, 80 µs high, then 40 bits (50 µs low, then 26 µs high a 0, 70 µs a 1): the humidity (%), the temperature (°C), whole, and their checksum. Once a second at most. Its temperature (0 to 50 °C) and humidity (20 to 90 %) are set while trying it (its − and +), as saved in its properties. Not a port of the HDL.':
    'Um sensor de temperatura e humidade num só fio, o seu DATA em dreno aberto (com uma resistência de pull-up, 10 kΩ): o anfitrião mantém DATA a 0 durante 18 ms ou mais e solta-o; ele responde 80 µs a 0, 80 µs a 1, e depois 40 bits (50 µs a 0, e então 26 µs a 1 para um 0, 70 µs para um 1): a humidade (%), a temperatura (°C), inteiras, e a sua soma de verificação. No máximo uma vez por segundo. A sua temperatura (0 a 50 °C) e humidade (20 a 90 %) definem-se ao experimentá-lo (o seu − e +), como guardadas nas suas propriedades. Não é um porto do HDL.',
  'A temperature and humidity sensor on one wire (AM2302), its DATA open drain (a pull-up on it, 10 kΩ): the host holds DATA low 1 ms or more and releases it; it answers 80 µs low, 80 µs high, then 40 bits (50 µs low, then 26 µs high a 0, 70 µs a 1): the humidity and the temperature in tenths (16 bits each, a negative temperature its top bit) and their checksum. Once every 2 seconds at most. Its temperature (−40 to 80 °C) and humidity (0 to 100 %) are set while trying it (its − and +), as saved in its properties. Not a port of the HDL.':
    'Um sensor de temperatura e humidade num só fio (AM2302), o seu DATA em dreno aberto (com uma resistência de pull-up, 10 kΩ): o anfitrião mantém DATA a 0 durante 1 ms ou mais e solta-o; ele responde 80 µs a 0, 80 µs a 1, e depois 40 bits (50 µs a 0, e então 26 µs a 1 para um 0, 70 µs para um 1): a humidade e a temperatura em décimas (16 bits cada, uma temperatura negativa com o bit mais alto a 1) e a sua soma de verificação. No máximo uma vez a cada 2 segundos. A sua temperatura (−40 a 80 °C) e humidade (0 a 100 %) definem-se ao experimentá-lo (o seu − e +), como guardadas nas suas propriedades. Não é um porto do HDL.',
  // a motion sensor, a PIR (#5463, core/circuit-pir.js)
  'Motion sensor (PIR, HC-SR501)': 'Sensor de movimento (PIR, HC-SR501)',
  'Hold time (s)': 'Tempo ativo (s)',
  'Retriggering (H)': 'Redisparável (H)',
  'A motion sensor (PIR): someone moving in front of it (press and hold its dome while trying it: its input, an input of the HDL) sets OUT to 1 for its hold time (3 to 300 s, its Properties); retriggering (its jumper at H), OUT stays at 1 while they move and for its hold time after; single (L), it falls after its hold time. Then it is blind for 2.5 s. Its minute of warming up at power-on is not simulated.':
    'Um sensor de movimento (PIR): alguém a mexer-se à sua frente (prima e mantenha premida a sua cúpula ao experimentá-lo: a sua entrada, uma entrada do HDL) põe OUT a 1 durante o seu tempo ativo (3 a 300 s, nas suas Propriedades); redisparável (o seu jumper em H), OUT fica a 1 enquanto se mexem e durante o tempo ativo depois disso; simples (L), desce ao fim do tempo ativo. Depois fica cego durante 2,5 s. O seu minuto de aquecimento ao ligar não é simulado.',
  // an SD card on SPI (#5477, core/circuit-sd.js)
  'SD card module (SPI, microSD)': 'Módulo de cartão SD (SPI, microSD)',
  'A microSD card module with a 32 MB SDHC card, on SPI (mode 0: MOSI read on SCK\'s rise; MISO released while CS is high): after 74 clocks or more with CS high, the SD protocol\'s commands: CMD0, CMD8, CMD55 + ACMD41 (idle, then ready), CMD58, CMD17 (a 512-byte block read) and CMD24 (a block written), by block number. Its blocks are empty at first; those written are kept while trying it, shown with its state. Not a port of the HDL.':
    'Um módulo de cartão microSD com um cartão SDHC de 32 MB, em SPI (modo 0: MOSI lido na subida de SCK; MISO solto enquanto CS está a 1): depois de 74 relógios ou mais com CS a 1, os comandos do protocolo SD: CMD0, CMD8, CMD55 + ACMD41 (em espera, depois pronto), CMD58, CMD17 (um bloco de 512 bytes lido) e CMD24 (um bloco escrito), pelo número do bloco. Os seus blocos começam vazios; os escritos ficam guardados enquanto o experimenta, mostrados com o seu estado. Não é um porto do HDL.',
  // a stepper motor on its driver board (#5476, core/circuit-stepper.js)
  'Stepper motor (28BYJ-48, ULN2003 board)': 'Motor passo-a-passo (28BYJ-48, placa ULN2003)',
  'A geared stepper motor (28BYJ-48) on its ULN2003 board: IN1 to IN4 at 1 turn on its coils A to D (its LEDs), and the coils on pull its rotor: in the order A, AB, B, BC, C, CD, D, DA (half steps, or A, B, C, D: full steps) its shaft turns clockwise, the other way anticlockwise; 4096 half steps a turn of its shaft (its gearbox, 1:64), one every 1 ms at most. A jump it cannot follow (the opposite coil) is said. Not a port of the HDL.':
    'Um motor passo-a-passo com redutor (28BYJ-48) na sua placa ULN2003: IN1 a IN4 a 1 ligam as suas bobinas A a D (os seus LEDs), e as bobinas ligadas puxam o rotor: na ordem A, AB, B, BC, C, CD, D, DA (meios passos, ou A, B, C, D: passos inteiros) o eixo roda no sentido horário, na ordem inversa no anti-horário; 4096 meios passos por volta do eixo (o seu redutor, 1:64), no máximo um a cada 1 ms. Um salto que não consegue seguir (a bobina oposta) é assinalado. Não é um porto do HDL.',
  // a rotary encoder (#5451, core/circuit-encoder.js)
  'Rotary encoder (KY-040)': 'Codificador rotativo (KY-040)',
  'A rotary encoder module (KY-040), 20 detents a turn: turning it joins CLK (A) and DT (B) to GND in quadrature, A first clockwise, B first anticlockwise, both open at each detent (its 10 kΩ pull-ups hold them high); pushing its knob joins SW to GND (no pull-up: the program\'s). A program counts the edges of A, reading B. Its turns and its switch are inputs of the HDL (ENC1_A, ENC1_B, ENC1_SW).':
    'Um módulo codificador rotativo (KY-040), 20 posições por volta: rodá-lo liga CLK (A) e DT (B) ao GND em quadratura, primeiro A no sentido horário, primeiro B no anti-horário, ambos abertos em cada posição (os seus pull-ups de 10 kΩ mantêm-nos a 1); premir o botão liga SW ao GND (sem pull-up: o do programa). Um programa conta as transições de A, lendo B. As suas voltas e o seu botão são entradas do HDL (ENC1_A, ENC1_B, ENC1_SW).',
  'A membrane keypad, 16 keys in 4 rows and 4 columns: a key joins its row (R1…R4) to its column (C1…C4) while pressed. A program scans it: its rows driven low one at a time, its columns pulled up and read. Each key an input of the HDL.':
    'Um teclado de membrana, 16 teclas em 4 linhas e 4 colunas: uma tecla liga a sua linha (R1…R4) à sua coluna (C1…C4) enquanto premida. Um programa varre-o: as linhas postas a 0 uma de cada vez, as colunas com pull-up e lidas. Cada tecla é uma entrada do HDL.',
  'A row of switches, each joining its pin to the one opposite while it is on. Inputs of the HDL.':
    'Uma fila de interruptores, cada um a ligar o seu pino ao oposto enquanto está ligado. Entradas do HDL.',
  'Drives its output to 1 and 0 in turn, at its frequency. An input of the HDL.': 'Põe a sua saída a 1 e a 0 alternadamente, à sua frequência. Uma entrada do HDL.',
  'A weak 1 (a resistor to +5 V): its net reads 1 unless something drives it to 0.': 'Um 1 fraco (uma resistência para +5 V): a sua rede lê 1 a menos que algo a ponha a 0.',
  'A weak 0 (a resistor to GND): its net reads 0 unless something drives it to 1.': 'Um 0 fraco (uma resistência para GND): a sua rede lê 0 a menos que algo a ponha a 1.',
  'Lights while its anode A is at 1 and its cathode K at 0. An output of the HDL.': 'Acende enquanto o seu ânodo A está a 1 e o seu cátodo K a 0. Uma saída do HDL.',
  'Seven segments a–g and a point DP, each an LED; common cathode: a segment lights while its pin is at 1 and COM at 0. Outputs of the HDL.':
    'Sete segmentos a–g e um ponto DP, cada um um LED; cátodo comum: um segmento acende enquanto o seu pino está a 1 e COM a 0. Saídas do HDL.',
  'Seven segments a–g and a point DP, each an LED; common anode: a segment lights while its pin is at 0 and COM at 1. Outputs of the HDL.':
    'Sete segmentos a–g e um ponto DP, cada um um LED; ânodo comum: um segmento acende enquanto o seu pino está a 0 e COM a 1. Saídas do HDL.',
  'Ten LEDs side by side, each lighting while its anode is at 1 and its cathode at 0. Outputs of the HDL.':
    'Dez LEDs lado a lado, cada um aceso enquanto o seu ânodo está a 1 e o seu cátodo a 0. Saídas do HDL.',
  'Shows the level of the net its tip touches: H (1), L (0), – (open) or X (unknown). Not a port of the HDL.':
    'Mostra o nível da rede em que a sua ponta toca: H (1), L (0), – (no ar) ou X (desconhecido). Não é um porto do HDL.',
  'a wire joins two different places': 'um fio liga dois sítios diferentes',   // (#5164)
  // (a System's instruments, #6433)
  "A computer's serial terminal on the bench: a cable joins its UART to a board's (its baud rate and frame the cable's); what the board sends shows in its window, what you type is sent. Its TX and RX the end of its USB-serial cable.":
    'O terminal série de um computador na bancada: um cabo liga a sua UART à de uma placa (a velocidade e a trama são as do cabo); o que a placa envia aparece na sua janela, o que escreve é enviado. O seu TX e o seu RX são a ponta do seu cabo USB-série.',
  'An MQTT broker on the bench: the boards whose MQTT interface names it publish and subscribe through it, a network (no cable). No pins.':
    'Um broker MQTT na bancada: as placas cuja interface MQTT o nomeia publicam e subscrevem através dele, uma rede (sem cabo). Sem pinos.',
  Instruments: 'Instrumentos',
  // (Part Info, #8289: web/js/part-info.js, core/part-datasheet.js)
  'Part Info…': 'Informação da Peça…', 'Part Info': 'Informação da Peça', 'Function': 'Função', 'Supply and electrical': 'Alimentação e características elétricas',
  'Its chip': 'O seu circuito integrado', 'Its pins wired to the board (Show inside)': 'Os seus pinos ligados à placa (Mostrar o interior)', 'Board I/O': 'E/S da placa',
  // (the sequential ICs' function tables' sections and notes, #8289: core/ic-tables-*.js)
  "each flip-flop (1, 2)": "cada flip-flop (1, 2)",
  "S and R both at 1: Q and Q̅ both at 1, not stable once they are released.": "S e R ambos a 1: Q e Q̅ ambos a 1, instável quando são libertados.",
  "A count moves the 1 to the next output (Q9 to Q0).": "Uma contagem passa o 1 para a saída seguinte (de Q9 para Q0).",
  "CO = 1 for the counts 0 to 4, 0 for 5 to 9.": "CO = 1 nas contagens de 0 a 4, 0 de 5 a 9.",
  "A reset clears every stage.": "Um reset limpa todos os andares.",
  "Each stage Qn toggles at the falling edge of the one before; Q2 and Q3 have no pin.": "Cada andar Qn inverte no flanco descendente do anterior; Q2 e Q3 não têm pino.",
  "P/S = 1 loads PI-1–PI-8 at once; P/S = 0 and CLK ↑ shift: stage 1 takes SER, each stage the one before's (Q6–Q8 show stages 6–8).": "P/S = 1 carrega PI-1–PI-8 de uma vez; P/S = 0 e CLK ↑ deslocam: o andar 1 recebe SER, cada andar o do anterior (Q6–Q8 mostram os andares 6–8).",
  "The rising edge of CP stores the word S selects.": "O flanco ascendente de CP guarda a palavra que S seleciona.",
  "STROBE = 0 holds the last digit; 10 to 15 show L, H, P, A, − and nothing.": "STROBE = 0 mantém o último algarismo; 10 a 15 mostram L, H, P, A, − e nada.",
  "DF IN = 1 inverts a–g: a square wave there, and on the display's common, drives a liquid crystal display.": "DF IN = 1 inverte a–g: uma onda quadrada aí, e no comum do mostrador, alimenta um mostrador de cristais líquidos.",
  "CBO̅ = 0 while CBI̅ = 0 at the last count (255 up, 0 down): to the next counter's CBI̅.": "CBO̅ = 0 enquanto CBI̅ = 0 na última contagem (255 a subir, 0 a descer): liga ao CBI̅ do contador seguinte.",
  "It counts up (9 to 0) at the rising edge of CLK while CLK INH = 0, or at the falling edge of CLK INH while CLK = 1, and holds otherwise; a–g show the digit.": "Conta para cima (de 9 para 0) no flanco ascendente de CLK enquanto CLK INH = 0, ou no flanco descendente de CLK INH enquanto CLK = 1, e mantém-se nos outros casos; a–g mostram o algarismo.",
  "RBI = 0 blanks a 0, and RBO = 0 then: RBO to the next digit's RBI blanks the leading zeros.": "RBI = 0 apaga um 0, e então RBO = 0: RBO ligado ao RBI do algarismo seguinte apaga os zeros à esquerda.",
  "Each falling edge of φI̅ counts one up; Q4 is the clock divided by 16, Q14 by 16384; Q1, Q2, Q3 and Q11 have no pin.": "Cada flanco descendente de φI̅ conta mais um; Q4 é o relógio dividido por 16, Q14 por 16384; Q1, Q2, Q3 e Q11 não têm pino.",
  "φO and φO̅ are the oscillator's inverters: a clock drives φI̅ (its resistors, capacitor or crystal do not oscillate here).": "φO e φO̅ são os inversores do oscilador: um relógio alimenta φI̅ (as suas resistências, condensador ou cristal não oscilam aqui).",
  "Counter A counts up at the rising edge of CLKA, counter B at CLKB's while CLKBEN̅ = 0; CCLR̅ = 0 clears both (asynchronous).": "O contador A conta para cima no flanco ascendente de CLKA, o B no de CLKB enquanto CLKBEN̅ = 0; CCLR̅ = 0 limpa ambos (assíncrono).",
  "The rising edge of RCLK stores both counters; Y0–Y7 show a byte of them: GAL̅ = 0 A's lower, GAU̅ A's upper, GBL̅ B's lower, GBU̅ B's upper; two of them at 0 is not in its datasheet (X).": "O flanco ascendente de RCLK guarda os dois contadores; Y0–Y7 mostram um byte deles: GAL̅ = 0 o inferior de A, GAU̅ o superior de A, GBL̅ o inferior de B, GBU̅ o superior de B; dois deles a 0 não está na folha de dados (X).",
  "RCOA̅ = 0 while counter A is at 65535: to CLKBEN̅, with CLKA and CLKB together, it makes one 32-bit counter.": "RCOA̅ = 0 enquanto o contador A está em 65535: ligado a CLKBEN̅, com CLKA e CLKB juntos, faz um só contador de 32 bits.",
  "A count moves the 1 to the next output (Q7 to Q0).": "Uma contagem passa o 1 para a saída seguinte (de Q7 para Q0).",
  "CO = 1 for the counts 0 to 3, 0 for 4 to 7.": "CO = 1 nas contagens de 0 a 3, 0 de 4 a 7.",
  "B/D̅ = 0 counts in decade (0 to 9) instead.": "B/D̅ = 0 conta em década (de 0 a 9).",
  "CO̅ = 0 while CI̅ = 0 at the last count (15 or 9 up, 0 down).": "CO̅ = 0 enquanto CI̅ = 0 na última contagem (15 ou 9 a subir, 0 a descer).",
  "A reset clears every stage; a count counts Q1–Q12 up, the table showing its first four stages.": "Um reset limpa todos os andares; uma contagem conta Q1–Q12 para cima, a tabela mostra os seus primeiros quatro andares.",
  "CO̅ = 0 while CI̅ = 0 at 9 counting up, at 0 counting down.": "CO̅ = 0 enquanto CI̅ = 0 em 9 a contar para cima, em 0 a contar para baixo.",
  "LE = 1 holds the BCD code latched while LE was 0: the segments show it.": "LE = 1 mantém o código BCD trincado enquanto LE estava a 0: os segmentos mostram-no.",
  "A–D is written A first: 1000 is 1.": "A–D escreve-se com A primeiro: 1000 é 1.",
  "each counter (1, 2)": "cada contador (1, 2)",
  "PRE̅ and CLR̅ both at 0: Q and Q̅ both at 1, not stable once they are released.": "PRE̅ e CLR̅ ambos a 0: Q e Q̅ ambos a 1, instável quando são libertados.",
  "each latch (1, 2 with 1C,2C; 3, 4 with 3C,4C)": "cada latch (1, 2 com 1C,2C; 3, 4 com 3C,4C)",
  "CLK and CLR̅ are common to both flip-flops. PRE̅ and CLR̅ both at 0: Q and Q̅ both at 1, not stable once they are released.": "CLK e CLR̅ são comuns aos dois flip-flops. PRE̅ e CLR̅ ambos a 0: Q e Q̅ ambos a 1, instável quando são libertados.",
  "R9 sets the count to 9 (QA–QD = 1001).": "R9 põe a contagem a 9 (QA–QD = 1001).",
  "CKA counts QA, CKB counts QB–QD (by 5): QA to CKB counts by 10.": "CKA conta QA, CKB conta QB–QD (por 5): QA ligado a CKB conta por 10.",
  "CLK ↑ shifts: the first stage takes A · B, each stage the one before's; QH is the eighth stage's.": "CLK ↑ desloca: o primeiro andar recebe A · B, cada andar o do anterior; QH é o do oitavo andar.",
  "CKB steps QB–QD (QB first) through 000, 100, 010, 001, 101, 011: QB and QC divide by 3, QD halves them.": "CKB faz QB–QD (QB primeiro) passar por 000, 100, 010, 001, 101, 011: QB e QC dividem por 3, QD divide-os por 2.",
  "CKA counts QA, CKB counts QB–QD (by 6): QA to CKB counts by 12.": "CKA conta QA, CKB conta QB–QD (por 6): QA ligado a CKB conta por 12.",
  "CKA counts QA, CKB counts QB–QD (by 8): QA to CKB counts by 16.": "CKA conta QA, CKB conta QB–QD (por 8): QA ligado a CKB conta por 16.",
  "Shift right: QA takes SER, QB takes QA…; shift left: wire QB to A, QC to B, QD to C and load.": "Deslocamento à direita: QA recebe SER, QB recebe QA…; à esquerda: ligar QB a A, QC a B, QD a C e carregar.",
  "RCO = 1 while ENT = 1 and QA–QD = 1001.": "RCO = 1 enquanto ENT = 1 e QA–QD = 1001.",
  "RCO = 1 while ENT = 1 and QA–QD = 1111.": "RCO = 1 enquanto ENT = 1 e QA–QD = 1111.",
  "The clear is synchronous, at the rising edge of CLK.": "A limpeza é síncrona, no flanco ascendente de CLK.",
  "QA takes A · B: A = 1 shifts in B, A = 0 or B = 0 shifts in 0.": "QA recebe A · B: A = 1 faz entrar B, A = 0 ou B = 0 faz entrar 0.",
  "SH/LD̅ = 0 loads A–H at once; CLK ↑ shifts: A takes SER, each stage the one before's; QH is H's stage, QH̅ its complement.": "SH/LD̅ = 0 carrega A–H de uma vez; CLK ↑ desloca: A recebe SER, cada andar o do anterior; QH é o andar de H, QH̅ o seu complemento.",
  "CLK and CLK INH are interchangeable: CLK INH = 1 holds.": "CLK e CLK INH são permutáveis: CLK INH = 1 mantém.",
  "SH/LD̅ = 0 and CLK ↑ load A–H; SH/LD̅ = 1 and CLK ↑ shift: A takes SER, each stage the one before's; QH is H's stage.": "SH/LD̅ = 0 e CLK ↑ carregam A–H; SH/LD̅ = 1 e CLK ↑ deslocam: A recebe SER, cada andar o do anterior; QH é o andar de H.",
  "The load is synchronous.": "A carga é síncrona.",
  "RCO̅ = 0 while ENT̅ = 0 and QA–QD = 1001 counting up, 0000 counting down.": "RCO̅ = 0 enquanto ENT̅ = 0 e QA–QD = 1001 a contar para cima, 0000 a contar para baixo.",
  "RCO̅ = 0 while ENT̅ = 0 and QA–QD = 1111 counting up, 0000 counting down.": "RCO̅ = 0 enquanto ENT̅ = 0 e QA–QD = 1111 a contar para cima, 0000 a contar para baixo.",
  "GW̅ = 0 writes D1–D4 into the word WB WA (transparent while GW̅ = 0); GW̅ = 1 holds the words.": "GW̅ = 0 escreve D1–D4 na palavra WB WA (transparente enquanto GW̅ = 0); GW̅ = 1 mantém as palavras.",
  "GR̅ = 0 reads the word RB RA on Q1–Q4; the outputs are open collector: a 1 or GR̅ = 1 is off.": "GR̅ = 0 lê a palavra RB RA em Q1–Q4; as saídas são de coletor aberto: um 1 ou GR̅ = 1 fica desligado.",
  "M or N = 1 turns the outputs off; the register still loads and clears.": "M ou N = 1 desliga as saídas; o registo continua a carregar e a limpar.",
  "1Q̅–4Q̅ = the complements of 1Q–4Q.": "1Q̅–4Q̅ = os complementos de 1Q–4Q.",
  "MAX/MIN = 1 at 9 counting up, at 0 counting down; RCO̅ = 0 while CLK = 0 and CTEN̅ = 0 at that count.": "MAX/MIN = 1 em 9 a contar para cima, em 0 a contar para baixo; RCO̅ = 0 enquanto CLK = 0 e CTEN̅ = 0 nessa contagem.",
  "MAX/MIN = 1 at 15 counting up, at 0 counting down; RCO̅ = 0 while CLK = 0 and CTEN̅ = 0 at that count.": "MAX/MIN = 1 em 15 a contar para cima, em 0 a contar para baixo; RCO̅ = 0 enquanto CLK = 0 e CTEN̅ = 0 nessa contagem.",
  "CO̅ = 0 while UP = 0 at 9; BO̅ = 0 while DOWN = 0 at 0.": "CO̅ = 0 enquanto UP = 0 em 9; BO̅ = 0 enquanto DOWN = 0 em 0.",
  "CO̅ = 0 while UP = 0 at 15; BO̅ = 0 while DOWN = 0 at 0.": "CO̅ = 0 enquanto UP = 0 em 15; BO̅ = 0 enquanto DOWN = 0 em 0.",
  "Shift right: QA takes SR SER, QB takes QA…; shift left: QD takes SL SER, QC takes QD….": "Deslocamento à direita: QA recebe SR SER, QB recebe QA…; à esquerda: QD recebe SL SER, QC recebe QD….",
  "Shift: QB takes QA, QC takes QB, QD takes QC; QA as a J-K̅ flip-flop. QD̅ = the complement of QD.": "Deslocamento: QB recebe QA, QC recebe QB, QD recebe QC; QA como um flip-flop J-K̅. QD̅ = o complemento de QD.",
  "CLK1 counts QA, CLK2 counts QB–QD (by 5): QA to CLK2 counts by 10.": "CLK1 conta QA, CLK2 conta QB–QD (por 5): QA ligado a CLK2 conta por 10.",
  "CLK1 counts QA, CLK2 counts QB–QD (by 8): QA to CLK2 counts by 16.": "CLK1 conta QA, CLK2 conta QB–QD (por 8): QA ligado a CLK2 conta por 16.",
  "output 1Q0 (address 00; each output at its address)": "saída 1Q0 (endereço 00; cada saída no seu endereço)",
  "CLR̅ = 1, G̅ = 0: the addressed output follows D, the others hold (addressable latch); CLR̅ = 0, G̅ = 0: the addressed output follows D, the others are 0 (demultiplexer); G̅ = 1, CLR̅ = 0: all outputs 0.": "CLR̅ = 1, G̅ = 0: a saída endereçada segue D, as outras mantêm-se (latch endereçável); CLR̅ = 0, G̅ = 0: a saída endereçada segue D, as outras ficam a 0 (desmultiplexador); G̅ = 1, CLR̅ = 0: todas as saídas a 0.",
  "A and B address both sections; 1Q1 stands for the outputs not addressed.": "A e B endereçam as duas secções; 1Q1 representa as saídas não endereçadas.",
  "output Q0 (address 000; each output at its address)": "saída Q0 (endereço 000; cada saída no seu endereço)",
  "Q1 stands for the outputs not addressed.": "Q1 representa as saídas não endereçadas.",
  "latches 1 and 3 (two S̅ inputs; 2 and 4 have one)": "latches 1 e 3 (duas entradas S̅; 2 e 4 têm uma)",
  "S̅ and R̅ both at 0: Q at 1, not stable once they are released.": "S̅ e R̅ ambos a 0: Q a 1, instável quando são libertados.",
  "OC = 0 turns the outputs off; the register still loads and shifts.": "OC = 0 desliga as saídas; o registo continua a carregar e a deslocar.",
  "OC̅ = 1 turns QA–QD off; QD' (always on) follows QD.": "OC̅ = 1 desliga QA–QD; QD' (sempre ligada) segue QD.",
  "The counter counts up at the rising edge of CCK while CCKEN̅ = 0 and CCLR̅ = 1; CCLR̅ = 0 clears it (asynchronous).": "O contador conta para cima no flanco ascendente de CCK enquanto CCKEN̅ = 0 e CCLR̅ = 1; CCLR̅ = 0 limpa-o (assíncrono).",
  "The rising edge of RCK stores the counter in the output register, which QA–QH show while G̅ = 0.": "O flanco ascendente de RCK guarda o contador no registo de saída, que QA–QH mostram enquanto G̅ = 0.",
  "RCO̅ = 0 while the counter is at 255.": "RCO̅ = 0 enquanto o contador está em 255.",
  "SRCLK ↑ shifts the shift register (its first stage takes SER, QH' its last stage); RCLK ↑ copies it to QA–QH.": "SRCLK ↑ desloca o registo de deslocamento (o seu primeiro andar recebe SER, QH' é o seu último andar); RCLK ↑ copia-o para QA–QH.",
  "QA–QH are open collector: a 1 is off.": "QA–QH são de coletor aberto: um 1 fica desligado.",
  "GR̅ = 0 reads the word RB RA on Q1–Q4; GR̅ = 1 turns them off.": "GR̅ = 0 lê a palavra RB RA em Q1–Q4; GR̅ = 1 desliga-as.",
  'Function table': 'Tabela de funções', 'count up': 'conta para cima', 'count down': 'conta para baixo', 'shift right': 'desloca à direita',
  'shift left': 'desloca à esquerda',
  'Datasheets': 'Folhas de dados', 'While': 'Enquanto', 'Integrated circuit': 'Circuito integrado', 'Breadboard': 'Breadboard', 'Power supply': 'Fonte de alimentação',
  'Pull resistor': 'Resistência de pull', 'Instrument': 'Instrumento', 'Shield': 'Shield', 'Analog part': 'Peça analógica', 'Sensor': 'Sensor', 'Actuator': 'Atuador',
  'Memory card': 'Cartão de memória', 'Clear input': 'Entrada de limpeza', 'Preset input': 'Entrada de preset', 'Data input': 'Entrada de dados',
  'Enable input': 'Entrada de ativação', 'Load input': 'Entrada de carga', 'Set input': 'Entrada de set', 'Reset input': 'Entrada de reset',
  'Supply VCC 5 V ± 5 %': 'Alimentação VCC 5 V ± 5 %', 'Input levels: VIH ≥ 2.0 V (a 1), VIL ≤ 0.8 V (a 0)': 'Níveis de entrada: VIH ≥ 2,0 V (um 1), VIL ≤ 0,8 V (um 0)',
  'Output levels: VOH ≥ 2.7 V, VOL ≤ 0.5 V': 'Níveis de saída: VOH ≥ 2,7 V, VOL ≤ 0,5 V', 'Supply VDD 3 V to 15 V (5 V on this bench)': 'Alimentação VDD de 3 V a 15 V (5 V nesta bancada)',
  'Input levels: VIH ≥ 70 % of VDD (a 1), VIL ≤ 30 % of VDD (a 0)': 'Níveis de entrada: VIH ≥ 70 % de VDD (um 1), VIL ≤ 30 % de VDD (um 0)',
  'Outputs swing from rail to rail': 'As saídas vão de uma alimentação à outra', 'Outputs: open collector (a pull-up resistor gives their 1)': 'Saídas: coletor aberto (uma resistência de pull-up dá o seu 1)',
  'Outputs: three-state (high impedance while disabled)': 'Saídas: tri-state (alta impedância enquanto desativadas)', 'Inputs: Schmitt trigger (hysteresis)': 'Entradas: Schmitt trigger (histerese)',
  // (a board's node settings in its Properties, #6433)
  'counter, decoder': 'contador, descodificador',   // (an FPGA's Modules' example, #7197)
  'Top module': 'Módulo de topo', 'Variant': 'Variante', 'Constraints file': 'Ficheiro de restrições', 'PS program': 'Programa do PS',
  'PS register map': 'Mapa de registos do PS', 'PL function': 'Função na PL', 'Firmware': 'Firmware', 'Python firmware': 'Firmware Python', '(default)': '(predefinido)', 'Base language': 'Linguagem de base', 'HDL language': 'Linguagem HDL', 'Its language: change it in its Properties, on the bench': 'A sua linguagem: mude-a nas suas Propriedades, na bancada',
  // an IC's second supply; why a KiCad logic IC is drawn only (#9236)
  'Two supplies: VDD (pin 16) for its inputs\' level, VCC (pin 1) for its outputs\'; it works while both are on the supply\'s +.': 'Duas alimentações: VDD (pino 16) para o nível das entradas, VCC (pino 1) para o das saídas; funciona com ambas no + da alimentação.',
  'Two supplies: VCC (pin 1) for its inputs\' level, VDD (pin 16) for its outputs\'; it works while both are on the supply\'s +. SELECT (pin 13) sets its inputs\' thresholds (1: TTL, 0: CMOS), not its logic.': 'Duas alimentações: VCC (pino 1) para o nível das entradas, VDD (pino 16) para o das saídas; funciona com ambas no + da alimentação. SELECT (pino 13) define os limiares das entradas (1: TTL, 0: CMOS), não a sua lógica.',
  'KiCad\'s 4060 and 74HC4060 symbols are not the chip of their datasheet: they have pins 9 and 10 as inputs, where ST\'s and TI\'s 4060 have the oscillator\'s outputs. The KiCad catalogue\'s 4060 and 74HC4060, those two pins corrected, behave.': 'Os símbolos 4060 e 74HC4060 do KiCad não são o circuito da sua folha de dados: têm os pinos 9 e 10 como entradas, e os 4060 da ST e da TI têm aí as saídas do oscilador. Os 4060 e 74HC4060 do catálogo do KiCad, com esses dois pinos corrigidos, funcionam.',
  'Digital only: its clock goes on φI̅ (pin 11), a resistor and capacitor or a crystal on φO and φO̅ (pins 10 and 9) does not oscillate.': 'Só digital: o relógio liga a φI̅ (pino 11); uma resistência e um condensador, ou um cristal, em φO e φO̅ (pinos 10 e 9) não oscilam.',
  'KiCad\'s 74LS293 symbol is not the chip of its datasheet: it is its 74LS290\'s, with set inputs on pins 1 and 3, where TI\'s 74LS293 has them not connected. The library\'s 74293 behaves.': 'O símbolo 74LS293 do KiCad não é o circuito da sua folha de dados: é o do seu 74LS290, com entradas de set nos pinos 1 e 3, que no 74LS293 da TI não estão ligados. O 74293 da biblioteca funciona.',
  'KiCad\'s 74LS385 symbol cannot be the chip: of its four adders\' sums, it has two (pins 2 and 9) as inputs and two (pins 12 and 19) as outputs. No datasheet of the 74LS385 could be read to put it right.': 'O símbolo 74LS385 do KiCad não pode ser o circuito: das somas dos seus quatro somadores, tem duas (pinos 2 e 9) como entradas e duas (pinos 12 e 19) como saídas. Não foi possível ler nenhuma folha de dados do 74LS385 para o corrigir.',
  'Its clock goes on OSC (pin 6), 10 kHz at most: a capacitor on it does not oscillate. A key counts once down, or up, for four periods of OSC; the chip\'s own time is its KBM capacitor\'s (pin 7), which is not read.': 'O relógio liga a OSC (pino 6), 10 kHz no máximo: um condensador nele não oscila. Uma tecla conta depois de quatro períodos de OSC premida, ou solta; o tempo do próprio circuito é o do condensador em KBM (pino 7), que não é lido.',
  // (the monostables, #9237: their notes, their tables')
  'each monostable (1, 2)': 'cada monoestável (1, 2)', 'timing resistor and capacitor': 'resistência e condensador de temporização', 'timing capacitor': 'condensador de temporização', 'its own timing resistor': 'a sua própria resistência de temporização',
  "⊓: a pulse at 1, ⊔: a pulse at 0; its length is its resistor's and capacitor's.": "⊓: um impulso a 1, ⊔: um impulso a 0; a duração é a da sua resistência e do seu condensador.",
  "Retriggerable: one more trigger before the pulse ends, and it lasts its whole length from there. The reset's rise starts none.": "Redisparável: mais um disparo antes de o impulso acabar, e dura toda a sua duração a partir daí. A subida do reset não inicia nenhum.",
  "Not retriggerable: a pulse under way goes on, whatever its inputs do.": "Não redisparável: um impulso em curso continua, façam o que fizerem as suas entradas.",
  "Retriggerable: one more trigger before the pulse ends, and it lasts its whole length from there. A pulse under way goes on whatever A1, A2, B1 and B2 do.": "Redisparável: mais um disparo antes de o impulso acabar, e dura toda a sua duração a partir daí. Um impulso em curso continua, façam o que fizerem A1, A2, B1 e B2.",
  "Retriggerable: one more trigger before the pulse ends, and it lasts its whole length from there. A pulse under way goes on whatever A̅ and B do.": "Redisparável: mais um disparo antes de o impulso acabar, e dura toda a sua duração a partir daí. Um impulso em curso continua, façam o que fizerem A̅ e B.",
  "Not retriggerable: a pulse under way goes on, whatever A̅ and B do.": "Não redisparável: um impulso em curso continua, façam o que fizerem A̅ e B.",
  "CLR̅ rising with A̅ = 0 and B = 1 starts a pulse too, if A̅ was 1 or B was 0 since the last one, while CLR̅ was 1.": "CLR̅ a subir com A̅ = 0 e B = 1 também inicia um impulso, se A̅ esteve a 1 ou B a 0 desde o último, com CLR̅ a 1.",
  "Its pulse lasts 0.7 × R × C: R from Rext/Cext to the supply's + (1.4 kΩ to 40 kΩ), or its own 2 kΩ with Rint on the supply's +; C between Cext and Rext/Cext (up to 1000 µF); 40 ns at least. Without them, or outside those values, its length is not known and its outputs read X.": "O impulso dura 0.7 × R × C: R de Rext/Cext ao + da fonte (1.4 kΩ a 40 kΩ), ou os seus próprios 2 kΩ com Rint no + da fonte; C entre Cext e Rext/Cext (até 1000 µF); 40 ns no mínimo. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulse lasts K × R × C, K 0.33 from 1 µF, by its data sheet's figure 7 below it (0.316 at 100 nF, 0.328 at 10 nF, 0.363 at 1 nF, 0.495 at 100 pF; its table's 4 to 5 µs at 10 kΩ and 1 nF is not that figure's 3.6 µs): R from Rext/Cext to the supply's + (5 kΩ to 260 kΩ), or its own 10 kΩ with Rint on the supply's +; C between Cext and Rext/Cext (100 pF or more). A new trigger in its first 0.22 ns per pF is ignored. Without them, or outside those values, its length is not known and its outputs read X.": "O impulso dura K × R × C, K 0.33 a partir de 1 µF, abaixo pela figura 7 da folha de dados (0.316 a 100 nF, 0.328 a 10 nF, 0.363 a 1 nF, 0.495 a 100 pF; os 4 a 5 µs da sua tabela a 10 kΩ e 1 nF não são os 3.6 µs dessa figura): R de Rext/Cext ao + da fonte (5 kΩ a 260 kΩ), ou os seus próprios 10 kΩ com Rint no + da fonte; C entre Cext e Rext/Cext (100 pF ou mais). Um novo disparo nos primeiros 0.22 ns por pF é ignorado. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulses last K × R × C, K 0.33 from 1 µF, by its data sheet's figure 7 below it (0.316 at 100 nF, 0.328 at 10 nF, 0.363 at 1 nF, 0.495 at 100 pF; its table's 4 to 5 µs at 10 kΩ and 1 nF is not that figure's 3.6 µs): R from Rext/Cext to the supply's + (5 kΩ to 260 kΩ); C between Cext and Rext/Cext (100 pF or more). A new trigger in its first 0.22 ns per pF is ignored. Without them, or outside those values, its length is not known and its outputs read X.": "Os impulsos duram K × R × C, K 0.33 a partir de 1 µF, abaixo pela figura 7 da folha de dados (0.316 a 100 nF, 0.328 a 10 nF, 0.363 a 1 nF, 0.495 a 100 pF; os 4 a 5 µs da sua tabela a 10 kΩ e 1 nF não são os 3.6 µs dessa figura): R de Rext/Cext ao + da fonte (5 kΩ a 260 kΩ); C entre Cext e Rext/Cext (100 pF ou mais). Um novo disparo nos primeiros 0.22 ns por pF é ignorado. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulses last 0.45 × R × C (at 5 V): R from Rext/Cext to the supply's + (5 kΩ or more); C between Cext and Rext/Cext (1 nF or more, where its data sheet's graph starts). Without them, or outside those values, its length is not known and its outputs read X.": "Os impulsos duram 0.45 × R × C (a 5 V): R de Rext/Cext ao + da fonte (5 kΩ ou mais); C entre Cext e Rext/Cext (1 nF ou mais, onde começa o gráfico da folha de dados). Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulses last R × C: R from Rext/Cext to the supply's + (1 kΩ or more); C between Cext and Rext/Cext (1 nF or more). A trigger in the first 0.3 of its length is ignored. Without them, or outside those values, its length is not known and its outputs read X.": "Os impulsos duram R × C: R de Rext/Cext ao + da fonte (1 kΩ ou mais); C entre Cext e Rext/Cext (1 nF ou mais). Um disparo nos primeiros 0.3 da duração é ignorado. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulses last 0.7 × R × C: R from Rext/Cext to the supply's + (1.4 kΩ to 100 kΩ); C between Cext and Rext/Cext (up to 1000 µF); 40 ns at least. Without them, or outside those values, its length is not known and its outputs read X.": "Os impulsos duram 0.7 × R × C: R de Rext/Cext ao + da fonte (1.4 kΩ a 100 kΩ); C entre Cext e Rext/Cext (até 1000 µF); 40 ns no mínimo. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulses last 0.5 × R × C: R from RXCX to the supply's + (5 kΩ to 10 MΩ); C between CX and RXCX (10 nF to 100 µF). Q̅ on -TR, or Q on +TR, makes it not retriggerable. Without them, or outside those values, its length is not known and its outputs read X.": "Os impulsos duram 0.5 × R × C: R de RXCX ao + da fonte (5 kΩ a 10 MΩ); C entre CX e RXCX (10 nF a 100 µF). Q̅ em -TR, ou Q em +TR, torna-o não redisparável. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulses last 0.2 × R × C × ln(VDD), 0.32 × R × C at 5 V: R from RXCX to the supply's + (5 kΩ to 1 MΩ); C between CX and RXCX (10 nF or more). Q̅ on B, or Q on A, makes it not retriggerable. Without them, or outside those values, its length is not known and its outputs read X.": "Os impulsos duram 0.2 × R × C × ln(VDD), 0.32 × R × C a 5 V: R de RXCX ao + da fonte (5 kΩ a 1 MΩ); C entre CX e RXCX (10 nF ou mais). Q̅ em B, ou Q em A, torna-o não redisparável. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  "Its pulses last R × C: R from RXCX to the supply's + (5 kΩ or more); C between CX and RXCX; 10 µs at least. Q̅ on B, or Q on A, makes it not retriggerable. Without them, or outside those values, its length is not known and its outputs read X.": "Os impulsos duram R × C: R de RXCX ao + da fonte (5 kΩ ou mais); C entre CX e RXCX; 10 µs no mínimo. Q̅ em B, ou Q em A, torna-o não redisparável. Sem eles, ou fora desses valores, a duração não é conhecida e as saídas leem X.",
  'An ideal switch: joined while on, either way, with no on-resistance; digital use.': 'Um interruptor ideal: ligado, une nos dois sentidos, sem resistência; uso digital.',
  'A phase-locked loop: its oscillator\'s frequency follows a voltage, a capacitor and resistors. That is analog, not logic: it is not simulated.': 'Uma malha de captura de fase (PLL): a frequência do seu oscilador segue uma tensão, um condensador e resistências. É analógico, não é lógica: não é simulado.',
  'A multivibrator that oscillates by itself, at a period its resistor and capacitor set: it is not simulated. A clock source gives a clock.': 'Um multivibrador que oscila sozinho, com um período dado pela sua resistência e pelo seu condensador: não é simulado. Uma fonte de relógio dá um relógio.',
  'Two voltage-controlled oscillators: their frequency follows a voltage and a capacitor. That is analog, not logic: they are not simulated. A clock source gives a clock.': 'Dois osciladores controlados por tensão: a sua frequência segue uma tensão e um condensador. É analógico, não é lógica: não são simulados. Uma fonte de relógio dá um relógio.',
  'VSS (pin 8) is its inputs\' low level, VEE (pin 7) its outputs\': here both go on the supply\'s −, and it works while they are.': 'VSS (pino 8) é o nível baixo das suas entradas, VEE (pino 7) o das suas saídas: aqui ambos ligam ao − da fonte, e funciona enquanto lá estão.',
  'KiCad\'s 7454 symbol is not the chip of its datasheet: it has its output on pin 6, where TI\'s 7454 has it on pin 8 (pin 6 not connected). The 74LS54N behaves.': 'O símbolo 7454 do KiCad não é o circuito da sua folha de dados: tem a saída no pino 6, e o 7454 da TI tem-na no pino 8 (o pino 6 não está ligado). O 74LS54N funciona.',
};
// the parts' titles (core/circuit-parts.js, core/circuit-ics.js)
const TITLE = { 'Multi-function Shield': 'Shield multifunções', 'Arduino Uno': 'Arduino Uno', 'Arduino Nano': 'Arduino Nano', 'Arduino Mega 2560': 'Arduino Mega 2560', 'Arduino Leonardo': 'Arduino Leonardo', 'ESP32 DevKitC': 'ESP32 DevKitC', 'Raspberry Pi Pico': 'Raspberry Pi Pico', 'Raspberry Pi Pico W': 'Raspberry Pi Pico W', 'BBC micro:bit v2': 'BBC micro:bit v2', 'Raspberry Pi Pico 2': 'Raspberry Pi Pico 2', 'Explorer 16/32': 'Explorer 16/32', 'Digilent Basys2': 'Digilent Basys2', 'Digilent Nexys2': 'Digilent Nexys2', 'Digilent Zybo Z7': 'Digilent Zybo Z7', 'Digilent Basys 3': 'Digilent Basys 3', 'Digilent Nexys A7': 'Digilent Nexys A7', 'Digilent Arty Z7': 'Digilent Arty Z7', 'Digilent PYNQ-Z1': 'Digilent PYNQ-Z1', 'TUL PYNQ-Z2': 'TUL PYNQ-Z2', 'Digilent Arty A7': 'Digilent Arty A7', 'Digilent Nexys3': 'Digilent Nexys3', 'Digilent Atlys': 'Digilent Atlys', 'Xilinx Spartan-3A Starter Kit': 'Xilinx Spartan-3A Starter Kit', 'Xilinx Spartan-3E Starter Kit': 'Xilinx Spartan-3E Starter Kit', 'Digilent Spartan-3 Starter Board': 'Digilent Spartan-3 Starter Board', 'Numato Elbert V2': 'Numato Elbert V2', 'Gadget Factory Papilio One': 'Gadget Factory Papilio One', 'Numato Mimas V2': 'Numato Mimas V2', 'Digilent Cmod S6': 'Digilent Cmod S6', 'Digilent Cmod A7': 'Digilent Cmod A7', '1BitSquared iCEBreaker': '1BitSquared iCEBreaker', 'Radiona ULX3S': 'Radiona ULX3S', 'STEP-MXO2 V1.1': 'STEP-MXO2 V1.1', 'Lattice MachXO3LF Starter Kit': 'Lattice MachXO3LF Starter Kit', 'Lattice CrossLink-NX Evaluation Board': 'Lattice CrossLink-NX Evaluation Board', 'Lattice Certus-NX Versa Evaluation Board': 'Lattice Certus-NX Versa Evaluation Board', 'Sipeed Tang Nano 9K': 'Sipeed Tang Nano 9K', 'Sipeed Tang Nano 20K': 'Sipeed Tang Nano 20K', 'Sipeed Tang Nano 4K': 'Sipeed Tang Nano 4K', 'Sipeed Tang Nano 4K + VGA': 'Sipeed Tang Nano 4K + VGA', 'Sipeed Tang Nano 1K': 'Sipeed Tang Nano 1K', 'Sipeed Tang Nano 1K + VGA': 'Sipeed Tang Nano 1K + VGA', 'Sipeed Tang Primer 20K': 'Sipeed Tang Primer 20K', 'Sipeed Tang Primer 20K + VGA': 'Sipeed Tang Primer 20K + VGA', 'Sipeed Tang Primer 25K': 'Sipeed Tang Primer 25K', 'Sipeed Tang Primer 25K + VGA': 'Sipeed Tang Primer 25K + VGA', 'RealDigital Boolean Board': 'RealDigital Boolean Board', 'RealDigital Urbana': 'RealDigital Urbana', 'tinyVision.ai UPduino v3': 'tinyVision.ai UPduino v3', 'GsD OrangeCrab': 'GsD OrangeCrab', 'Colorlight i5': 'Colorlight i5', 'Terasic DE1-SoC': 'Terasic DE1-SoC', 'Terasic DE10-Nano': 'Terasic DE10-Nano', 'Terasic DE2-115': 'Terasic DE2-115', 'Terasic DE10-Lite': 'Terasic DE10-Lite', 'Terasic DE0-CV': 'Terasic DE0-CV', 'Terasic DE0-Nano': 'Terasic DE0-Nano', 'Digilent Arty S7': 'Digilent Arty S7', 'EDGE Spartan 6': 'EDGE Spartan 6', 'Cologne Chip GateMate FPGA Evaluation Board': 'Cologne Chip GateMate FPGA Evaluation Board', Terminal: 'Terminal', 'MQTT broker': 'Broker MQTT',
  'Half breadboard': 'Meia placa de ensaio', 'Full breadboard (its rails split in the middle)': 'Placa de ensaio inteira (as linhas de alimentação cortadas ao meio)',
  'Power supply (+5 V, GND)': 'Fonte de alimentação (+5 V, GND)', 'Logic switch': 'Interruptor lógico',
  'Push button (momentary, normally open)': 'Botão de pressão (momentâneo, normalmente aberto)', 'Slide switch (SPDT)': 'Comutador deslizante (SPDT)',
  'DIP switch (4)': 'Interruptor DIP (4)', 'DIP switch (8)': 'Interruptor DIP (8)', 'Keypad 4×4 (matrix)': 'Teclado 4×4 (matricial)', 'Clock source': 'Fonte de relógio',
  'Pull-up (a weak 1)': 'Pull-up (um 1 fraco)', 'Pull-down (a weak 0)': 'Pull-down (um 0 fraco)', LED: 'LED',
  '7-segment display, common cathode': 'Mostrador de 7 segmentos, cátodo comum', '7-segment display, common anode': 'Mostrador de 7 segmentos, ânodo comum',
  'LED bar (10)': 'Barra de LEDs (10)', 'Character LCD 16×2 (HD44780)': 'LCD de caracteres 16×2 (HD44780)', 'Temperature sensor LM75 (I²C)': 'Sensor de temperatura LM75 (I²C)', 'Servo (SG90, PWM)': 'Servo (SG90, PWM)', 'Graphic OLED 128×64 (SSD1306, I²C)': 'OLED gráfico 128×64 (SSD1306, I²C)', 'Logic probe': 'Sonda lógica', 'Hex inverter': 'Seis inversores', 'Hex Schmitt-trigger inverter': 'Seis inversores Schmitt-trigger',
  // (the chips of switches, #9237)
  'Quad bilateral switch': 'Quatro interruptores bilaterais', 'Quad bilateral switch, low on-resistance': 'Quatro interruptores bilaterais, baixa resistência',
  '8-channel analog multiplexer/demultiplexer': 'Multiplexador/desmultiplexador analógico de 8 canais', 'Dual 4-channel analog multiplexer/demultiplexer': 'Dois multiplexadores/desmultiplexadores analógicos de 4 canais',
  'Triple 2-channel analog multiplexer/demultiplexer': 'Três multiplexadores/desmultiplexadores analógicos de 2 canais', 'Dual 4-channel analog data selector': 'Dois seletores de dados analógicos de 4 canais',
  '10-bit bus switch': 'Interruptor de barramento de 10 bits',
  // (KiCad's level shifters, #9236)
  'Hex inverting buffer/converter, two supplies': 'Seis buffers inversores/conversores, duas alimentações', 'Hex buffer/converter, two supplies': 'Seis buffers/conversores, duas alimentações',
  'Hex level shifter, two supplies': 'Seis conversores de nível, duas alimentações',
  // (KiCad's other gates, #4397)
  'Hex buffer, open collector': 'Seis buffers, coletor aberto', 'Hex buffer': 'Seis buffers', 'Hex inverting buffer': 'Seis buffers inversores',
  'Dual 4-input NAND, Schmitt trigger': 'Duas portas NAND de 4 entradas, Schmitt-trigger', 'Quad 2-input NAND, Schmitt trigger': 'Quatro portas NAND de 2 entradas, Schmitt-trigger',
  'Quad 2-input NAND, open collector, high voltage': 'Quatro portas NAND de 2 entradas, coletor aberto, alta tensão',
  'Quad 2-input NOR buffer': 'Quatro portas NOR de 2 entradas, buffer', 'Quad 2-input NOR buffer, open collector': 'Quatro portas NOR de 2 entradas, buffer, coletor aberto',
  'Quad 2-input NAND buffer': 'Quatro portas NAND de 2 entradas, buffer', 'Quad 2-input NAND buffer, open collector': 'Quatro portas NAND de 2 entradas, buffer, coletor aberto',
  'Dual 4-input NAND buffer': 'Duas portas NAND de 4 entradas, buffer', '13-input NAND': 'Uma porta NAND de 13 entradas', 'Quad 2-input XNOR': 'Quatro portas XNOR de 2 entradas',
  'Dual AND-OR-INVERT (3-3 and 2-2 inputs)': 'Duas portas AND-OR-INVERT (3-3 e 2-2 entradas)', '4-wide AND-OR-INVERT (2-3-3-2 inputs)': 'Uma porta AND-OR-INVERT de 4 termos (2-3-3-2 entradas)',
  '2-wide 4-input AND-OR-INVERT': 'Uma porta AND-OR-INVERT de 2 termos de 4 entradas',
  // (the three-state buffers, #4397)
  'Quad buffer, 3-state outputs, active-low enables': 'Quatro buffers, saídas tri-state, enables ativos a 0',
  'Quad buffer, 3-state outputs, active-high enables': 'Quatro buffers, saídas tri-state, enables ativos a 1',
  'Octal inverting buffer, 3-state outputs': 'Oito buffers inversores, saídas tri-state', 'Octal buffer, 3-state outputs': 'Oito buffers, saídas tri-state',
  'Octal buffer, 3-state outputs, complementary enables': 'Oito buffers, saídas tri-state, enables complementares',
  'Hex buffer, 3-state outputs, common enables': 'Seis buffers, saídas tri-state, enables comuns', 'Hex inverting buffer, 3-state outputs, common enables': 'Seis buffers inversores, saídas tri-state, enables comuns',
  'Hex buffer, 3-state outputs, 4 and 2 enabled': 'Seis buffers, saídas tri-state, ativados 4 e 2', 'Hex inverting buffer, 3-state outputs, 4 and 2 enabled': 'Seis buffers inversores, saídas tri-state, ativados 4 e 2',
  'Octal inverting buffer, 3-state outputs, flow-through': 'Oito buffers inversores, saídas tri-state, entradas e saídas em lados opostos',
  'Octal buffer, 3-state outputs, flow-through': 'Oito buffers, saídas tri-state, entradas e saídas em lados opostos',
  'Quad bus transceiver, inverting, 3-state outputs': 'Quatro transceptores de barramento, inversores, saídas tri-state',
  'Quad bus transceiver, 3-state outputs': 'Quatro transceptores de barramento, saídas tri-state', 'Octal bus transceiver, 3-state outputs': 'Oito transceptores de barramento, saídas tri-state',
  'Hex inverter, open collector': 'Seis inversores, coletor aberto', 'Hex inverter buffer, open collector': 'Seis inversores buffer, coletor aberto',
  // the MSI ICs (#3900, core/circuit-msi.js)
  'BCD to 7-segment decoder/driver, open collector, active low': 'Descodificador BCD para 7 segmentos, coletor aberto, ativo a 0',
  'BCD to 7-segment decoder/driver, active high': 'Descodificador BCD para 7 segmentos, ativo a 1', '3-to-8 line decoder': 'Descodificador de 3 para 8 linhas',
  'Dual 2-to-4 line decoder': 'Dois descodificadores de 2 para 4 linhas', '8-to-1 line multiplexer': 'Multiplexador de 8 para 1 linha',
  'Dual 4-to-1 line multiplexer': 'Dois multiplexadores de 4 para 1 linha', 'Quad 2-to-1 line multiplexer': 'Quatro multiplexadores de 2 para 1 linha',
  '4-bit binary full adder': 'Somador binário completo de 4 bits', '4-bit magnitude comparator': 'Comparador de magnitude de 4 bits',
  // the sequential ICs (#3900, core/circuit-seq.js)
  'Dual D flip-flop, preset and clear (rising edge)': 'Dois flip-flops D, preset e clear (flanco ascendente)',
  'Dual J-K flip-flop, preset and clear (falling edge)': 'Dois flip-flops J-K, preset e clear (flanco descendente)',
  // (the ICs written once in VHDL, #4397)
  'Dual D flip-flop, set and reset (rising edge)': 'Dois flip-flops D, set e reset (flanco ascendente)', 'Dual J-K flip-flop, set and reset (rising edge)': 'Dois flip-flops J-K, set e reset (flanco ascendente)',
  'Dual J-K flip-flop, clear (falling edge)': 'Dois flip-flops J-K, clear (flanco descendente)', 'Dual J-K flip-flop, preset (falling edge)': 'Dois flip-flops J-K, preset (flanco descendente)',
  'Dual J-K flip-flop, preset, common clock and clear (falling edge)': 'Dois flip-flops J-K, preset, relógio e clear comuns (flanco descendente)',
  'Dual J-K̅ flip-flop, preset and clear (rising edge)': 'Dois flip-flops J-K̅, preset e clear (flanco ascendente)',
  '4-bit bistable latch, Q and Q̅': 'Quatro latches biestáveis, Q e Q̅', '4-bit bistable latch': 'Quatro latches biestáveis', 'Quad S̅-R̅ latch': 'Quatro latches S̅-R̅',
  'Hex D flip-flop, clear (rising edge)': 'Seis flip-flops D, clear (flanco ascendente)', 'Quad D flip-flop, clear, Q and Q̅ (rising edge)': 'Quatro flip-flops D, clear, Q e Q̅ (flanco ascendente)',
  'Octal D flip-flop, clear (rising edge)': 'Oito flip-flops D, clear (flanco ascendente)', 'Octal D flip-flop, enable (rising edge)': 'Oito flip-flops D, enable (flanco ascendente)',
  'Hex D flip-flop, enable (rising edge)': 'Seis flip-flops D, enable (flanco ascendente)', 'Quad D flip-flop, enable, Q and Q̅ (rising edge)': 'Quatro flip-flops D, enable, Q e Q̅ (flanco ascendente)',
  '4-bit D register, 3-state outputs (rising edge)': 'Registo D de 4 bits, saídas tri-state (flanco ascendente)', 'Octal transparent latch, 3-state outputs': 'Oito latches transparentes, saídas tri-state',
  'Octal D flip-flop, 3-state outputs (rising edge)': 'Oito flip-flops D, saídas tri-state (flanco ascendente)',
  'Octal transparent latch, 3-state outputs, flow-through': 'Oito latches transparentes, saídas tri-state, entradas e saídas em lados opostos',
  'Octal D flip-flop, 3-state outputs, flow-through (rising edge)': 'Oito flip-flops D, saídas tri-state, entradas e saídas em lados opostos (flanco ascendente)',
  // (the counters written once in VHDL, #4397)
  'Synchronous decade counter, asynchronous clear': 'Contador de década síncrono, clear assíncrono', 'Synchronous decade counter, synchronous clear': 'Contador de década síncrono, clear síncrono',
  'Synchronous up/down decade counter': 'Contador de década síncrono crescente/decrescente', 'Synchronous up/down binary counter': 'Contador binário síncrono crescente/decrescente',
  'Synchronous up/down decade counter, dual clock': 'Contador de década síncrono crescente/decrescente, dois relógios',
  'Presettable decade counter (divide by 2 and by 5, falling edges)': 'Contador de década com carregamento (divide por 2 e por 5, flancos descendentes)',
  'Presettable 4-bit binary counter (divide by 2 and by 8, falling edges)': 'Contador binário de 4 bits com carregamento (divide por 2 e por 8, flancos descendentes)',
  'Dual decade counter (divide by 2 and by 5, falling edges)': 'Dois contadores de década (divide por 2 e por 5, flancos descendentes)',
  'Dual 4-bit binary counter (falling edge)': 'Dois contadores binários de 4 bits (flanco descendente)',
  'Divide-by-12 counter (divide by 2 and by 6, falling edges)': 'Contador divisor por 12 (divide por 2 e por 6, flancos descendentes)',
  '8-bit binary counter, output register, 3-state outputs': 'Contador binário de 8 bits, registo de saída, saídas tri-state',
  '8-bit synchronous up/down counter, 3-state outputs': 'Contador síncrono crescente/decrescente de 8 bits, saídas tri-state', 'Dual 16-bit binary counter, output register, 3-state outputs': 'Dois contadores binários de 16 bits, registo de saída, saídas tri-state',
  '14-stage binary ripple counter and oscillator': 'Contador binário assíncrono de 14 andares e oscilador', 'Decade counter with 7-segment outputs, ripple blanking': 'Contador de década com saídas de 7 segmentos, apagamento de zeros',
  '14-stage binary ripple counter': 'Contador binário assíncrono de 14 andares', '12-stage binary ripple counter': 'Contador binário assíncrono de 12 andares',
  'Octal counter/divider with 8 decoded outputs': 'Contador/divisor por 8 com 8 saídas descodificadas',
  'Presettable up/down counter, binary or decade': 'Contador crescente/decrescente com carregamento, binário ou de década',
  'Presettable up/down decade counter': 'Contador de década pré-carregável crescente/decrescente',
  'Dual BCD up counter': 'Dois contadores BCD crescentes', 'Dual 4-bit binary up counter': 'Dois contadores binários crescentes de 4 bits',
  // (the shift registers written once in VHDL, #4397)
  '8-bit serial in, serial out shift register': 'Registo de deslocamento de 8 bits, entrada e saída série',
  '4-bit shift register, parallel load (falling edges)': 'Registo de deslocamento de 4 bits, carregamento paralelo (flancos descendentes)',
  '8-bit parallel in, serial out shift register, clear': 'Registo de deslocamento de 8 bits, entrada paralela e saída série, clear',
  '4-bit parallel-access shift register, J-K̅ serial input': 'Registo de deslocamento de 4 bits de acesso paralelo, entrada série J-K̅',
  '4-bit shift register, parallel load, 3-state outputs (falling edge)': 'Registo de deslocamento de 4 bits, carregamento paralelo, saídas tri-state (flanco descendente)',
  '8-bit shift register, output register with clear': 'Registo de deslocamento de 8 bits, registo de saída com clear',
  '8-bit shift register, output latches, open-collector outputs': 'Registo de deslocamento de 8 bits, latches de saída, saídas em coletor aberto',
  '8-stage static shift register with asynchronous parallel load': 'Registo de deslocamento estático de 8 andares com carregamento paralelo assíncrono',
  // (the decoders, display drivers and encoders written once in VHDL, #4397)
  'BCD to decimal decoder': 'Descodificador BCD para decimal', 'BCD to decimal decoder/driver, open collector': 'Descodificador/driver BCD para decimal, coletor aberto',
  '3-to-8 line decoder with address latches, outputs active low': 'Descodificador de 3 para 8 linhas com latches de endereço, saídas ativas a 0',
  '3-to-8 line decoder with address latches, outputs active high': 'Descodificador de 3 para 8 linhas com latches de endereço, saídas ativas a 1',
  '3-to-8 line decoder, outputs active high': 'Descodificador de 3 para 8 linhas, saídas ativas a 1', '4-to-16 line decoder': 'Descodificador de 4 para 16 linhas',
  'Dual 2-to-4 line decoder/demultiplexer': 'Dois descodificadores/desmultiplexadores de 2 para 4 linhas',
  'Dual 2-to-4 line decoder/demultiplexer, open collector': 'Dois descodificadores/desmultiplexadores de 2 para 4 linhas, coletor aberto',
  'BCD to 7-segment decoder/driver, open collector, active high': 'Descodificador BCD para 7 segmentos, coletor aberto, ativo a 1',
  '10-line to 4-line priority encoder': 'Codificador de prioridade de 10 para 4 linhas', '8-line to 3-line priority encoder': 'Codificador de prioridade de 8 para 3 linhas',
  'BCD to 7-segment decoder/driver, open collector (30 V), active low, tails': 'Descodificador BCD para 7 segmentos, coletor aberto (30 V), ativo a 0, com caudas',
  'BCD to 7-segment decoder/driver, open collector (15 V), active low, tails': 'Descodificador BCD para 7 segmentos, coletor aberto (15 V), ativo a 0, com caudas',
  'BCD to 7-segment decoder/driver, open collector, active high, tails': 'Descodificador BCD para 7 segmentos, coletor aberto, ativo a 1, com caudas', 'BCD to 7-segment latch/decoder/driver for liquid crystal displays': 'Latch e descodificador BCD para 7 segmentos, para mostradores de cristais líquidos',
  'BCD to 7-segment decoder/driver, active high, tails': 'Descodificador BCD para 7 segmentos, ativo a 1, com caudas',
  'BCD to 7-segment latch/decoder/driver, phase input': 'Latch/descodificador BCD para 7 segmentos, entrada de fase',
  '20-key encoder, 3-state outputs': 'Codificador de 20 teclas, saídas tri-state',
  // (the monostables, #9237)
  "Monostable, Schmitt-trigger input": "Monoestável, entrada Schmitt-trigger", "Retriggerable monostable, clear": "Monoestável redisparável, clear",
  "Dual retriggerable monostable, clear": "Dois monoestáveis redisparáveis, clear", "Dual retriggerable monostable, clear, CMOS": "Dois monoestáveis redisparáveis, clear, CMOS",
  "Dual retriggerable monostable, clear, TTL-level CMOS": "Dois monoestáveis redisparáveis, clear, CMOS com níveis TTL", "Dual monostable, Schmitt-trigger input, clear": "Dois monoestáveis, entrada Schmitt-trigger, clear",
  "Dual monostable, retriggerable, reset": "Dois monoestáveis, redisparáveis, reset", "Dual monostable, retriggerable, resettable": "Dois monoestáveis, redisparáveis, com reset",
  "Dual precision monostable, retriggerable, resettable": "Dois monoestáveis de precisão, redisparáveis, com reset",
  '8-line to 3-line priority encoder, 3-state outputs': 'Codificador de prioridade de 8 para 3 linhas, saídas tri-state',
  // (the multiplexers, arithmetic, comparators and parity ICs written once in VHDL, #4397)
  'Quad 2-to-1 line multiplexer, inverting': 'Quatro multiplexadores de 2 para 1 linha, inversores',
  'Quad 2-to-1 line multiplexer, 3-state outputs': 'Quatro multiplexadores de 2 para 1 linha, saídas tri-state',
  'Quad 2-to-1 line multiplexer, inverting, 3-state outputs': 'Quatro multiplexadores de 2 para 1 linha, inversores, saídas tri-state',
  '8-to-1 line multiplexer, 3-state outputs': 'Multiplexador de 8 para 1 linha, saídas tri-state',
  'Dual 4-to-1 line multiplexer, 3-state outputs': 'Dois multiplexadores de 4 para 1 linha, saídas tri-state',
  'Dual 4-to-1 line multiplexer, inverting': 'Dois multiplexadores de 4 para 1 linha, inversores',
  'Dual 4-to-1 line multiplexer, inverting, 3-state outputs': 'Dois multiplexadores de 4 para 1 linha, inversores, saídas tri-state',
  'Quad 2-input multiplexer with storage (rising edge)': 'Quatro multiplexadores de 2 entradas com registo (flanco ascendente)', 'Quad 2-input multiplexer with storage, Q and Q̅ (rising edge)': 'Quatro multiplexadores de 2 entradas com registo, Q e Q̅ (flanco ascendente)',
  'Quad 2-input multiplexer with storage (falling edge)': 'Quatro multiplexadores de 2 entradas com registo (flanco descendente)',
  '4-bit arithmetic logic unit': 'Unidade aritmética e lógica de 4 bits', 'Look-ahead carry generator': 'Gerador de transporte antecipado',
  '9-bit odd/even parity generator/checker': 'Gerador/verificador de paridade par/ímpar de 9 bits', '8-bit identity comparator': 'Comparador de igualdade de 8 bits',
  // (the memories and storage ICs written once in VHDL, #4397)
  '4 × 4 register file, 3-state outputs': 'Banco de registos de 4 × 4, saídas tri-state', '4 × 4 register file, open-collector outputs': 'Banco de registos de 4 × 4, saídas em coletor aberto',
  '8-bit addressable latch': 'Latch endereçável de 8 bits', 'Dual 4-bit addressable latch': 'Dois latches endereçáveis de 4 bits',
  '4-bit cascadable shift register, 3-state outputs (falling edge)': 'Registo de deslocamento de 4 bits em cascata, saídas tri-state (flanco descendente)',
  'Decade counter (divide by 2 and by 5, falling edges)': 'Contador de década (divide por 2 e por 5, flancos descendentes)',
  '4-bit binary counter (divide by 2 and by 8, falling edges)': 'Contador binário de 4 bits (divide por 2 e por 8, flancos descendentes)',
  'Synchronous 4-bit binary counter, asynchronous clear': 'Contador binário síncrono de 4 bits, clear assíncrono',
  'Synchronous 4-bit binary counter, synchronous clear': 'Contador binário síncrono de 4 bits, clear síncrono',
  'Synchronous 4-bit up/down binary counter': 'Contador binário síncrono crescente/decrescente de 4 bits',
  'Synchronous 4-bit up/down binary counter, dual clock': 'Contador binário síncrono crescente/decrescente de 4 bits, dois relógios',
  '8-bit serial in, parallel out shift register': 'Registo de deslocamento de 8 bits, entrada série, saída paralela',
  '8-bit parallel in, serial out shift register': 'Registo de deslocamento de 8 bits, entrada paralela, saída série',
  '4-bit bidirectional universal shift register': 'Registo de deslocamento universal bidirecional de 4 bits',
  '8-bit shift register with output latches, 3-state': 'Registo de deslocamento de 8 bits com latches de saída, 3 estados',
  'BCD to 7-segment latch/decoder/driver, active high': 'Latch/descodificador BCD para 7 segmentos, ativo a 1',
  'Decade counter/divider with 10 decoded outputs': 'Contador/divisor de década com 10 saídas descodificadas' };
const COUNT = { Quad: ['Quatro portas', 2], Triple: ['Três portas', 3], Dual: ['Duas portas', 4] };
const GATES = '(?:Quad 2|Triple 3|Dual 4|8)-input (?:NAND|AND|OR|NOR|XOR)(?:, open collector)?';
const TITLES = `(?:${[...Object.keys(TITLE).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), GATES].join('|')})`;
const title = (t) => TITLE[t] ?? t.replace(/^(?:(Quad|Triple|Dual) \d|8)-input (\w+)(, open collector)?$/, (m, n, g, oc) => `${n ? COUNT[n][0] : 'Uma porta'} ${g} de ${n ? COUNT[n][1] : 8} entradas${oc ? ', coletor aberto' : ''}`);
// (the library's parts a KiCad part may behave as besides its ICs, #4349: their titles, with their article)
const OTHER = { LED: 'o LED', 'Slide switch (SPDT)': 'o comutador deslizante (SPDT)', 'Push button (momentary, normally open)': 'o botão de pressão (momentâneo, normalmente aberto)' };
const OTHERS = `(${Object.keys(OTHER).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`;
const BY = { symbol: 'pelo seu símbolo', 'Silinx.Model': 'pelo seu Silinx.Model' };
export const CIRCUIT_PT_PATTERNS = [
  // (Identify, #8232)
  [/^The connected boards of (\w+)'s kind \((.+)\):$/, 'As placas ligadas do tipo de $1 ($2):'],
  [/^The boards of (\w+)'s kind \((.+)\) this browser may use:$/, 'As placas do tipo de $1 ($2) que este navegador pode usar:'],
  [/^Web Serial gives no serial number of an? (.+)'s port: in this browser its board is chosen by its port at each Program; identify its boards from the local server$/, 'O Web Serial não dá o número de série da porta de uma $1: neste navegador a sua placa é escolhida pela porta em cada Programar; identifique as suas placas a partir do servidor local'],
  [/^this browser does not drive the (.+)'s USB: (identify its boards|program it|program its PROM|capture its signals) from the local server$/, (m, b, w) => `este navegador não controla o USB da ${b}: ${{ 'identify its boards': 'identifique as suas placas', 'program it': 'programe-a', 'program its PROM': 'programe a sua PROM', 'capture its signals': 'capture os seus sinais' }[w]} a partir do servidor local`],   // (#8494)
  // (the browser edition's note on programming the board, by its USB, iMPACT's, #8519: core/usb-program-note.js)
  [/^This browser does not drive the (.+)'s USB: program it from the local server\.$/, (m, b) => `Este navegador não controla o USB da ${b}: programe-a a partir do servidor local.`],
  [/^The browser programs the FPGA through the board's own USB port \(its (Digilent Adept USB|DFU bootloader|.+)\), with WebUSB: Chrome or Edge, not Firefox or Safari, nor any browser on an iPad or iPhone \(all run on Safari's engine there\)\.$/,
    (m, c) => `O navegador programa a FPGA pela porta USB da própria placa (${{ 'Digilent Adept USB': 'o seu USB Digilent Adept', 'DFU bootloader': 'o seu bootloader DFU' }[c] ?? `o seu ${c}`}), com WebUSB: Chrome ou Edge, não Firefox nem Safari, nem nenhum navegador num iPad ou iPhone (aí todos usam o motor do Safari).`],
  [/^The first time, choose the board in the list the browser shows\.$/, 'Da primeira vez, escolha a placa na lista que o navegador mostra.'],
  [/^• Windows: if Digilent Adept is installed, its driver holds the board; to use it from the browser, give it the WinUSB driver with Zadig \(zadig\.akeo\.ie; Adept then no longer sees it until its driver is put back\)\.$/,
    '• Windows: se o Digilent Adept estiver instalado, o seu driver fica com a placa; para a usar a partir do navegador, dê-lhe o driver WinUSB com o Zadig (zadig.akeo.ie; o Adept deixa então de a ver até o seu driver ser reposto).'],
  [/^• Windows: if FTDI's driver holds the board, give it the WinUSB driver with Zadig \(zadig\.akeo\.ie; FTDI's tools then no longer see it until its driver is put back\)\.$/,
    '• Windows: se o driver da FTDI ficar com a placa, dê-lhe o driver WinUSB com o Zadig (zadig.akeo.ie; as ferramentas da FTDI deixam então de a ver até o seu driver ser reposto).'],
  [/^• Linux: allow access to the board \(a udev rule: (.+)\)\.$/, (m, r) => `• Linux: permita o acesso à placa (uma regra udev: ${r}).`],
  [/^• Close (Adept, iMPACT|openFPGALoader, Vivado's Hardware Manager) or the Silinx application first: one program at a time can use the board\.$/,
    (m, w) => `• Feche primeiro ${w === 'Adept, iMPACT' ? 'o Adept, o iMPACT' : 'o openFPGALoader, o Hardware Manager do Vivado'} ou a aplicação Silinx: só um programa de cada vez pode usar a placa.`],
  [/^The Platform Flash \(PROM\) is programmed the same way: select it in the chain\.$/, 'A Platform Flash (PROM) programa-se da mesma forma: selecione-a na cadeia.'],
  [/^\(now (\w+)'s\)$/, '(agora de $1)'],
  [/^mspdebug and MSP430Flasher cannot pick an eZ-FET by its serial number: connect one (.+) at a time$/, 'o mspdebug e o MSP430Flasher não escolhem um eZ-FET pelo seu número de série: ligue uma $1 de cada vez'],
  // (an Explorer 16/32's, #8492: its PKOB4 by MPLAB IPE's ipecmd)
  [/^the browser edition reaches no PKOB4 \(its protocol is Microchip's own\): identify its boards from the local server, with MPLAB IPE$/, 'a edição de navegador não chega a nenhum PKOB4 (o seu protocolo é próprio da Microchip): identifique as suas placas a partir do servidor local, com o MPLAB IPE'],
  [/^Identify (\w+): no (.+) connected$/, 'Identificar $1: nenhuma $2 ligada'],
  [/^Identify (\w+): (.+)$/, (m, n, r) => `Identificar ${n}: ${t(r)}`],
  // (the component view's status line, #6590, its singulars and plurals, #6718)
  [/^(\d+) (components?) · (\d+) (links?)$/, (m, a, c, b, l) => `${a} ${c === 'component' ? 'componente' : 'componentes'} · ${b} ${l === 'link' ? 'ligação' : 'ligações'}`],
  [/^(\d+) (other parts?): Components again shows (?:it|them)$/, (m, k, o) => (o === 'other part' ? `${k} outra peça: Componentes de novo mostra-a` : `${k} outras peças: Componentes de novo mostra-as`)],
  [/^Node (\S+)$/, 'Nó $1'],   // (a board's node settings' title, #6433)
  // (ngspice, #5386: Try it's console lines, core/circuit-spice.js)
  [/^ngspice: one way — the digital outputs, as Silinx simulated them, drive ngspice's analog circuit; ngspice's waveforms change nothing of the digital side$/, 'ngspice: num só sentido — as saídas digitais, como o Silinx as simulou, comandam o circuito analógico do ngspice; as formas de onda do ngspice não mudam nada do lado digital'],
  [/^ngspice: running (.+)'s ([\d.]+ m?s)…$/, 'ngspice: a simular $2 de $1…'],
  [/^ngspice: (\S+) (-?[\d.]+) V \(Silinx: (-?[\d.]+ V|—)\)$/, 'ngspice: $1 $2 V (Silinx: $3)'],
  [/^ngspice: (\S+) (CH[12]) from (-?[\d.]+) V to (-?[\d.]+) V, (-?[\d.]+) V at the end$/, 'ngspice: $1 $2 de $3 V a $4 V, $5 V no fim'],
  [/^ngspice: (\S+)((?: CH[12])?) not on an analog net$/, 'ngspice: $1$2 não está numa rede analógica'],
  [/^ngspice: downloading eecircuit-engine ([\d.]+) \(about (\d+) MB, from (\S+): once, then kept in (.+)\)…$/, 'ngspice: a descarregar o eecircuit-engine $1 (cerca de $2 MB, de $3: uma vez, depois guardado em $4)…'],
  // a KiCad part behaving as the library's LED, slide switch or push button (#4349)
  [new RegExp(`^(.+), as the ${OTHERS} of the library: click it, then the drawing \\(Esc: done\\)$`), (m, v, t) => `${v}, como ${OTHER[t]} da biblioteca: clique nela e depois no desenho (Esc: terminar)`],
  [new RegExp(`^(.+), as the ${OTHERS} of the library \\((.+), (.+)\\): click it to import it into the project$`), (m, v, t, lib, lic) => `${v}, como ${OTHER[t]} da biblioteca (${lib}, ${lic}): clique para a importar para o projeto`],
  [new RegExp(`^Behaves as the ${OTHERS} of the library \\(by its (symbol|Silinx\\.Model)\\)\\.$`), (m, t, b) => `Comporta-se como ${OTHER[t]} da biblioteca (${BY[b]}).`],
  [new RegExp(`^As the ${OTHERS} \\(by its (symbol|Silinx\\.Model)\\)$`), (m, t, b) => `Como ${OTHER[t]} (${BY[b]})`],
  [new RegExp(`^(.+): as the ${OTHERS} of the library$`), (m, v, t) => `${v}: como ${OTHER[t]} da biblioteca`],
  [/^— the circuit has errors: ([\s\S]+)$/, '— o circuito tem erros: $1'],
  // the status line's counts (#2763)
  [/^(\d+) IC\(s\) · (\d+) input\(s\) · (\d+) display\(s\) · (\d+) wire\(s\)$/, '$1 CI(s) · $2 entrada(s) · $3 mostrador(es) · $4 fio(s)'],
  // the library's parts and ICs, their tips, the selection's title, a pinout's
  [new RegExp(`^(\\d{4,5}) (${TITLES})$`), (m, n, t) => `${n} ${title(t)}`],
  [new RegExp(`^(${TITLES}): click it, then the drawing \\(Esc: done\\)$`), (m, t) => `${title(t)}: clique nela e depois no desenho (Esc: terminar)`],
  // (a part's heading, U1: Logic switch; not I/O Pin Planning's Board: Digilent Basys2, its own field, #5396)
  [new RegExp(`^(?!Board: )([A-Za-z]\\w*): (${TITLES})$`), (m, id, t) => `${id}: ${title(t)}`],
  [new RegExp(`^(${TITLES}): pinout$`), (m, t) => `${title(t)}: pinos`],
  [new RegExp(`^(${TITLES})$`), (m, t) => title(t)],
  [/^((?:SN74LS|CD)\d{2,4}B?): pinout$/, '$1: pinos'],
  [/^Input ([A-Za-z]\w*(?:_…)?) of the HDL$/, 'Entrada $1 do HDL'], [/^Output ([A-Za-z]\w*(?:_…)?) of the HDL$/, 'Saída $1 do HDL'],
  [/^Wire ([A-Za-z]\w*)$/, 'Fio $1'], [/^Cable ([A-Za-z]\w*)$/, 'Cabo $1'], [/^Lever (\d+)$/, 'Alavanca $1'],
  // a project's KiCad parts (#4281): their tips, what they behave as, a pinout
  [/^(.+), as the (\d{4,5}): click it, then the drawing \(Esc: done\)$/, '$1, como o $2: clique nela e depois no desenho (Esc: terminar)'],
  // (a part package's, #6394)
  // (the Part editor, #6394 phase 4)
  [/^Pin (\d+)$/, 'Pino $1'],
  [/^Segment ([a-g])$/, 'Segmento $1'],
  [/^(\w+\.silinx-part\.json): it cannot be tried: (.+)$/s, '$1: não pode ser experimentada: $2'],
  [/^(\w+\.silinx-part\.json): it stopped: (.+)$/s, '$1: parou: $2'],
  [/^(\w+\.silinx-part\.json): the drawing '(.+)' is over 16 KB$/, "$1: o desenho '$2' tem mais de 16 KB"],
  [/^The link of the part (\w+) \((.+?)\), copied: (\S+)$/, 'A ligação da peça $1 ($2), copiada: $3'],
  [/^The part's link was not made: (.+)\.$/s, 'A ligação da peça não foi feita: $1.'],
  [/^The part was not imported: (.+)\.$/s, 'A peça não foi importada: $1.'],
  [/^The parts catalogue was not read: (.+)\.$/s, 'O catálogo de peças não foi lido: $1.'],
  [/^The catalogue's part (\S+) was not read: (.+)\.$/s, 'A peça $1 do catálogo não foi lida: $2.'],
  [/^Open a part's link: (.+)\.$/s, 'Abrir a ligação de uma peça: $1.'],
  [/^Add (an LED|a display|a slide switch|a button|a text|a potentiometer|a serial display): click its place on the part$/, (m, w) => `Acrescentar ${{ 'an LED': 'um LED', 'a display': 'um mostrador', 'a slide switch': 'um interruptor deslizante', 'a button': 'um botão', 'a text': 'um texto', 'a potentiometer': 'um potenciómetro', 'a serial display': 'um mostrador série' }[w]}: clique no seu lugar na peça`],
  [/^The project has a part (\w+) already\.$/, 'O projeto já tem uma peça $1.'],
  [/^The part was not made: (.+)\.$/s, 'A peça não foi criada: $1.'],
  [/^(\w+\.silinx-part\.json): not saved: (.+)$/s, '$1: não guardada: $2'],
  [/^(\d+) pin\(s\) · (\d+) input\(s\) · (\d+) output\(s\)(?: · (\d+) row\(s\))?$/, (m, p, i, o, r) => `${p} pino(s) · ${i} entrada(s) · ${o} saída(s)${r ? ` · ${r} linha(s)` : ''}`],
  [/^(.+), by its truth table: click it, then the drawing \(Esc: done\)$/, '$1, pela sua tabela de verdade: clique nela e depois no desenho (Esc: terminar)'],
  [/^(.+), by its state machine: click it, then the drawing \(Esc: done\)$/, '$1, pela sua máquina de estados: clique nela e depois no desenho (Esc: terminar)'],
  [/^(.+), by its module of HDL: click it, then the drawing \(Esc: done\)$/, '$1, pelo seu módulo de HDL: clique nela e depois no desenho (Esc: terminar)'],
  [/^(.+): click it to copy it into the project and place it$/, '$1: clique nela para a copiar para o projeto e a colocar'],
  [/^The project has a part (\w+) already$/, 'O projeto já tem uma peça $1'],
  [/^Your library has a part (\w+) already$/, 'A sua biblioteca já tem uma peça $1'],
  [/^Your library: a part left out: (.+)\.$/s, 'A sua biblioteca: uma peça deixada de fora: $1.'],
  [/^The part file '(.+)' was not imported: (.+)\.$/s, "O ficheiro de peça '$1' não foi importado: $2."],
  [/^The part was not added to your library: this browser did not keep it \((.+)\)\.$/s, 'A peça não foi adicionada à sua biblioteca: este navegador não a guardou ($1).'],
  [/^The part was not added to your library: (.+)\.$/s, 'A peça não foi adicionada à sua biblioteca: $1.'],
  [/^(\w+) (replaced in|added to) your library(?: from '(.+?)')?: (.+)$/s, (m, id, how, f, rest) => `${id} ${how === 'added to' ? 'adicionada à' : 'substituída na'} sua biblioteca${f ? ` a partir de '${f}'` : ''}: ${rest}`],
  [/^The part was not saved: (.+)\.$/s, 'A peça não foi guardada: $1.'],
  [/^(\w+\.silinx-part\.json) exported: the part (\w+) \((.+)\)\.$/, '$1 exportado: a peça $2 ($3).'],
  [/^(parts\/\w+\.silinx-part\.json) removed\.$/, '$1 removido.'],
  [/^Your library has no part (\w+)\.$/, 'A sua biblioteca não tem a peça $1.'],
  [/^The part (\w+) was not placed: (.+)\.$/s, 'A peça $1 não foi colocada: $2.'],
  [/^The part (\w+) was not removed from your library: (.+)\.$/s, 'A peça $1 não foi removida da sua biblioteca: $2.'],
  [/^(\w+) removed from your library\.$/, '$1 removida da sua biblioteca.'],
  [/^Remove (parts\/\w+\.silinx-part\.json) from the project\? A circuit that uses it will lack it\.$/, 'Remover $1 do projeto? Um circuito que a use ficará sem ela.'],
  [/^The project has another part (\w+)\. Replace it with your library's\?$/, 'O projeto tem outra peça $1. Substituí-la pela da sua biblioteca?'],
  [/^Remove (\w+) from your library\?$/, 'Remover $1 da sua biblioteca?'],
  [/^(.+), drawn only \(not simulated\): click it, then the drawing \(Esc: done\)$/, '$1, só desenhada (não simulada): clique nela e depois no desenho (Esc: terminar)'],
  [/^Behaves as the (\d{4,5}) of the library \(by its part number\)\.$/, 'Comporta-se como o $1 da biblioteca (pela sua referência).'],
  [/^Behaves as the (\d{4,5}) of the library \(by its Silinx\.Model\)\.$/, 'Comporta-se como o $1 da biblioteca (pelo seu Silinx.Model).'],
  [/^(.+): pinout$/, '$1: pinos'],
  // a KiCad part modelled by a module of the project (#4283)
  [/^(.+), by its module (\w+): click it, then the drawing \(Esc: done\)$/, '$1, pelo seu módulo $2: clique nela e depois no desenho (Esc: terminar)'],
  // (a module of the project, a part of its own, #6839)
  [/^The project's module (\w+) \((.+)\): simulated by it, in Try it and in the HDL\.$/, 'O módulo $1 do projeto ($2): simulado por ele, no Experimentar e no HDL.'],
  [/^The project's module (\w+): simulated by it, in Try it and in the HDL\.$/, 'O módulo $1 do projeto: simulado por ele, no Experimentar e no HDL.'],
  [/^The palette's symbol (\w+), the project's module (\w+) \((.+)\): simulated by it, in Try it and in the HDL\.$/, 'O símbolo $1 da paleta, o módulo $2 do projeto ($3): simulado por ele, no Experimentar e no HDL.'],
  [/^A level of the (\w+) symbol's composition: simulated by its own HDL, in Try it and in the circuit's HDL\.$/, 'Um nível da composição do símbolo $1: simulado pelo seu próprio HDL, no Experimentar e no HDL do circuito.'],
  [/^(\w+) \((\w+)\): a circuit cannot hold its own module$/, '$1 ($2): um circuito não pode conter o seu próprio módulo'],
  [/^(\w+) \((\w+)\): a circuit cannot hold itself: (.+)$/, '$1 ($2): um circuito não pode conter-se a si próprio: $3'],   // (through others, #7195)
  // (Implement in…, #7196: core/implement-in.js, core/implement-in-apply.js)
  [/^(\w+) \((\w+)\) implemented in (\S+): removed from the bench with (\d+) wire\(s\); instantiate (\w+) in (\S+)'s top to use it$/, '$1 ($2) implementado em $3: retirado da bancada com $4 fio(s); instancie $5 no topo de $6 para o usar'],
  [/^(\S+) moved into (\S+)'s folder: (\S+)$/, '$1 movido para a pasta de $2: $3'],
  [/^(\S+): its HDL now in (VHDL|Verilog), (\S+)'s language$/, '$1: o seu HDL agora em $2, a linguagem de $3'],
  [/^(\w+) \((\w+)\): (.+) (reach|reaches) no pin of (\S+): wire each to one of its pins first$/, (m, c, mod, pins, v, d) => `${c} (${mod}): ${pins} não ${v === 'reach' ? 'chegam' : 'chega'} a nenhum pino de ${d}: ligue cada um a um dos seus pinos primeiro`],
  [/^(\w+) \((\w+)\): (a drawing's module|a hand-written VHDL or Verilog module) cannot be implemented in (an FPGA|a microcontroller) \((\S+)\)$/,
    (m, c, mod, src, k, d) => `${c} (${mod}): ${src === 'a drawing\'s module' ? 'o módulo de um desenho' : 'um módulo VHDL ou Verilog escrito à mão'} não pode ser implementado ${k === 'an FPGA' ? 'numa FPGA' : 'num microcontrolador'} (${d})`],
  [/^(\S+): no virtual chip of a module of the project on the bench$/, '$1: nenhum chip virtual de um módulo do projeto na bancada'],
  [/^(\S+): no device on the bench \((.*)\)$/, (m, d, l) => `${d}: nenhum dispositivo na bancada (${l === 'none' ? 'nenhum' : l})`],
  [/^(\w+), the project's module \((.+)\): click it, then the drawing \(Esc: done\)$/, '$1, módulo do projeto ($2): clique nele e depois no desenho (Esc: terminar)'],
  [/^(\w+), the project's module: click it, then the drawing \(Esc: done\)$/, '$1, o módulo do projeto: clique nele e depois no desenho (Esc: terminar)'],
  // (a schematic's palette block, a level of its composition, #7052)
  // (a device's own chip on its bench, #6840)
  [/^The (.+) in its (\w+) package \(its pins on its four sides\): a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it\.$/, 'O $1 no seu encapsulamento $2 (os seus pinos nos quatro lados): um dispositivo sem placa na sua bancada; o Experimentar executa nele o seu topo, os seus pinos os que as suas restrições colocam, ligados ao circuito à sua volta.'],
  [/^The (.+) in its (\w+) package \(its ball grid seen from above\): a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it\.$/, 'O $1 no seu encapsulamento $2 (a sua grelha de esferas vista de cima): um dispositivo sem placa na sua bancada; o Experimentar executa nele o seu topo, os seus pinos os que as suas restrições colocam, ligados ao circuito à sua volta.'],
  [/^The (.+) in its (\w+) package \(([A-Z]+-\d+), its ball grid seen from above\): a device with no board on its bench; Try it runs its top on it, its pins those its constraints place, wired to the circuit around it\.$/, 'O $1 no seu encapsulamento $2 ($3, a sua grelha de esferas vista de cima): um dispositivo sem placa na sua bancada; o Experimentar executa nele o seu topo, os seus pinos os que as suas restrições colocam, ligados ao circuito à sua volta.'],
  [/^Simulated by the project's module (\w+), in Try it and in the HDL\.$/, 'Simulada pelo módulo $1 do projeto, no Experimentar e no HDL.'],
  [/^By its module (\w+)$/, 'Pelo seu módulo $1'],
  // the KiCad exports (#4282): the choice of the ICs, the package's hint
  [/^All the library's ICs \((\d+)\)$/, 'Todos os CIs da biblioteca ($1)'], [/^With the library's ICs \((\d+)\)$/, 'Com os CIs da biblioteca ($1)'],
  [/^With the library's parts \((\d+)\), their footprints too$/, 'Com as peças da biblioteca ($1), também os seus footprints'], [/^This circuit's ICs \((\d+)\)$/, 'Os CIs deste circuito ($1)'],
  [/^The project's KiCad parts \(its parts\/ folder: (\d+) file\(s\)\) as a KiCad Plugin and Content Manager package, to install in KiCad or to import in Silinx\.$/, 'As peças KiCad do projeto (a sua pasta parts/: $1 ficheiro(s)) como um pacote do Plugin and Content Manager do KiCad, para instalar no KiCad ou importar no Silinx.'],
  // the KiCad catalogue (#4305): its parts' tips, a replace asked
  [/^(.+), as the (\d{4,5}): (.+) \((.+), (.+)\): click it to import it into the project$/, (m, v, n, t, lib, lic) => `${v}, como o ${n}: ${title(t)} (${lib}, ${lic}): clique para a importar para o projeto`],
  [/^(.+), drawn only: (\d+) pin\(s\)(, DIP-\d+)? \((.+), (.+)\): click it to import it into the project$/, '$1, só desenhada: $2 pino(s)$3 ($4, $5): clique para a importar para o projeto'],
  [/^(parts\/.+): the project has it already$/, '$1: o projeto já o tem'],   // (before \". Replace it?\" or \". Replace the files of the library?\", i18n-messages.js's, #6273)
  [/^As the (\d{4,5}) \(by its part number\)$/, 'Como o $1 (pela sua referência)'], [/^As the (\d{4,5}) \(by its Silinx\.Model\)$/, 'Como o $1 (pelo seu Silinx.Model)'],
  [/^(\d+) symbol\(s\): (parts\/.+)$/, '$1 símbolo(s): $2'], [/^A footprint: (parts\/.+)$/, 'Um footprint: $1'],
  [/^(.+): (\d+) symbol librar(?:y|ies), (\d+) footprint\(s\)$/, '$1: $2 biblioteca(s) de símbolos, $3 footprint(s)'],
  // a part moved or turned onto the leads of others, refused (core/circuit-edit.js, #5162)
  [/^(.+) cannot be turned: it would land on the leads of (.+), joining them$/, 'Não é possível rodar $1: ficaria sobre os terminais de $2, ligando-os'],
  [/^(.+) cannot be moved there: it would land on the leads of (.+), joining them$/, 'Não é possível mover $1 para aí: ficaria sobre os terminais de $2, ligando-os'],
  // (the editor's messages in the console: a wire, its properties, Try it's, #5164)
  [/^The circuit cannot be simulated: ([\s\S]+)$/, 'O circuito não pode ser simulado: $1'],
  // (a circuit's boards, not run by its own Try it: the bench's, #7550, #7785)
  [/^Try it runs the circuit's own parts; its boards \((.+)\) run on (the bench's|their device's) Try it$/, (m, b, w) => `Experimentar corre as peças do próprio circuito; as suas placas (${b}) correm ${w === 'the bench\'s' ? 'no Experimentar da bancada' : 'no Experimentar do seu dispositivo'}`],
  [/^Short circuit at (\S+) ns: (.+) driven to 0 and 1 at once$/, 'Curto-circuito aos $1 ns: $2 levado a 0 e a 1 ao mesmo tempo'],
  [/^The circuit oscillates: still changing (\S+) ns after (\S+) ns \((.*)\)$/, 'O circuito oscila: ainda a mudar $1 ns depois de $2 ns ($3)'],
  [/^(\S+): no clear orthogonal path \(the parts' pins and the other wires in the way\): drawn straight there$/, '$1: nenhum caminho ortogonal livre (os pinos das peças e os outros fios no caminho): desenhado a direito aí'],
  [/^hz: a frequency from (\S+) to (\S+) Hz$/, 'hz: uma frequência de $1 a $2 Hz'],
  // its Check's errors and warnings (core/circuit-check.js, core/circuit-kicad-hdl.js checkModels, #5185)
  [/^A wire and a part are both named (\S+)$/, 'Um fio e uma peça têm ambos o nome $1'],
  [/^(.+) are on the same hole \((\S+)\) \((\S+)\)$/, (m, q, h, k) => `${pins(q)} estão no mesmo furo (${h}) (${k})`],
  [/^(.+) are on the same point \((\S+)\)$/, (m, q, k) => `${pins(q)} estão no mesmo ponto (${k})`],
  [/^(\S+) \((.+)\): (PA[23]) reaches only the ST-LINK's serial port on the board as shipped, not (\S+): for it to reach the header, close the solder bridges SB62 and SB63 and open SB13 and SB14$/,
    '$1 ($2): $3 só chega à porta série do ST-LINK na placa tal como vem de fábrica, não ao $4: para chegar ao conector, feche as pontes de solda SB62 e SB63 e abra a SB13 e a SB14'],
  [/^(\S+) \((.+)\) is drawn only: it is not simulated and its pins drive nothing$/, '$1 ($2) só está desenhada: não é simulada e os seus pinos não comandam nada'],
  [/^The wire (\S+)'s (start|end) \((\S+)\) joins nothing$/, (m, w, e, k) => `${e === 'start' ? 'O início' : 'O fim'} do fio ${w} (${k}) não liga a nada`],
  [/^The circuit's name '(.*)' is not a valid HDL name$/, "O nome do circuito '$1' não é um nome válido do HDL"],
  [/^(\S+): no part '(.*)' in the library$/, "$1: não há nenhuma peça '$2' na biblioteca"],
  [/^A (\S+) has no id$/, 'Uma peça $1 não tem id'], [/^Two parts are named (\S+)$/, 'Há duas peças com o nome $1'],
  [/^(\S+): its label '(.*)' is a bus's bit: a part of one port only \(a switch, a button, a clock, an LED\) has one$/,
    "$1: a sua etiqueta '$2' é um bit de um barramento: só uma peça de um único porto (um interruptor, um botão, um relógio, um LED) o tem"],
  [/^(\S+): its label '(.*)' is not a valid HDL name$/, "$1: a sua etiqueta '$2' não é um nome válido do HDL"],
  [/^(\S+): its label '(.*)' is the circuit's name$/, "$1: a sua etiqueta '$2' é o nome do circuito"],
  [/^(\S+): its label '(.*)' is (\S+)'s too( \(.+\))?$/, "$1: a sua etiqueta '$2' é também a de $3$4"],
  [/^The bus (\S+) has no bit (\d+) \(its bits: (.+)\): its bits 0 to (\d+), each a part's$/, 'O barramento $1 não tem o bit $2 (os seus bits: $3): os seus bits de 0 a $4, cada um de uma peça'],
  [/^The bus (\S+): (\S+) is an (input|output), (\S+) an (input|output): a bus is one or the other$/, (m, b, x, k, y, l) => `O barramento ${b}: ${x} é ${IO[k]}, ${y} ${IO[l]}: um barramento é uma coisa ou a outra`],
  [/^The bus (\S+) is also (\S+)'s port$/, 'O barramento $1 é também o porto de $2'],
  [/^(.+) \(3-state\) and (.+) drive one net: a short whenever (one is|it is) enabled$/, (m, a, b, w) => `${pins(a)} (tri-state) e ${pins(b)} comandam uma rede: um curto-circuito sempre que ${w === 'one is' ? 'um estiver' : 'estiver'} habilitado`],
  [/^Short circuit: the supply's \+ and − are joined \((.+)\)$/, (m, n) => `Curto-circuito: o + e o − da fonte estão ligados (${pins(n)})`],
  [/^Short circuit: (.+) \(open collector\) on the supply's \+ rail: a short whenever (one is|it is) 0$/, (m, q, w) => `Curto-circuito: ${pins(q)} (coletor aberto) na linha + da fonte: um curto-circuito sempre que ${w === 'one is' ? 'um estiver' : 'estiver'} a 0`],
  [/^Short circuit: (.+) (drives?) the supply's ([+−]) rail$/, (m, q, d, r) => `Curto-circuito: ${pins(q)} ${d === 'drive' ? 'comandam' : 'comanda'} a linha ${r} da fonte`],
  [/^Short circuit: (.+) drive one net \(a short whenever they differ\)$/, (m, q) => `Curto-circuito: ${pins(q)} comandam uma rede (um curto-circuito sempre que forem diferentes)`],
  // (a chip's switch, #9237)
  [/^Short circuit while a switch of (\S+) is on: it joins the supply's \+ and −$/, 'Curto-circuito enquanto um interruptor de $1 está ligado: une o + e o − da fonte'],
  [/^A switch of (\S+) joins two driven nets while it is on \((.+); (.+)\): a short whenever they differ$/, (m, p, a, b) => `Um interruptor de ${p} une duas redes comandadas enquanto está ligado (${pins(a)}; ${pins(b)}): um curto-circuito sempre que forem diferentes`],
  [/^(.+): open collector with no pull-up: the net floats while (they are|it is) off \(a 74LS input reads it high, an LED stays off\)$/,
    (m, q, w) => `${pins(q)}: coletor aberto sem pull-up: a rede flutua enquanto ${w === 'they are' ? 'estiverem desligados' : 'estiver desligado'} (uma entrada 74LS lê-a a 1, um LED fica apagado)`],
  [/^Short circuit while (\S+) is (pressed|on|off|turned)(?: \(its key (\S+)\)| \((its switch)\)| \(its ([AB]) contact closed\))?: it joins the supply's \+ and −$/,
    (m, p, w, k, s, c) => `Curto-circuito enquanto ${p} está ${HOW[w]}${k ? ` (a sua tecla ${k})` : s ? ' (o seu botão)' : c ? ` (o seu contacto ${c} fechado)` : ''}: liga o + e o − da fonte`],
  [/^(\S+) joins two driven nets while (pressed|on|off|turned)(?: \(its key (\S+)\)| \((its switch)\)| \(its ([AB]) contact closed\))? \((.+); (.+)\): one of its sides must be driven by nothing else$/,
    (m, p, w, k, s, c, a, b) => `${p} liga duas redes comandadas enquanto ${HOW[w]}${k ? ` (a sua tecla ${k})` : s ? ' (o seu botão)' : c ? ` (o seu contacto ${c} fechado)` : ''} (${pins(a)}; ${pins(b)}): um dos seus lados não pode ser comandado por mais nada`],
  [/^(\S+) \((.+)\) is powered the wrong way round: its (\S+) \(pin (\d+)\) on the supply's − and its (\S+) \(pin (\d+)\) on its \+$/, '$1 ($2) está alimentado ao contrário: o seu $3 (pino $4) no − da fonte e o seu $5 (pino $6) no +'],
  [/^(\S+) \((.+)\) is not powered: (.+)$/, (m, p, v, w) => `${p} (${v}) não está alimentado: ${w.replace(/its (\S+) \(pin (\d+)\) is not on the supply's ([+−])/g, 'o seu $1 (pino $2) não está no $3 da fonte').replace(/ and /g, ' e ')}`],
  [/^(\S+) pin (\d+) \((.+)\) floats while (the button (\S+) is released|no key of (\S+) is pressed|the switch of (\S+) is released|the ([AB]) contact of (\S+) is open|(\S+) is (off|on)): (a 74LS input reads high|a CMOS input reads X)$/,
    (m, p, n, q, w, b, kp, es, ec, ep, c, o, r) => `${p} pino ${n} (${q}) flutua enquanto ${b ? `o botão ${b} está solto` : kp ? `nenhuma tecla de ${kp} está premida` : es ? `o botão de ${es} está solto` : ec ? `o contacto ${ec} de ${ep} está aberto` : `${c} está ${HOW[o]}`}: ${READS[r]}`],
  [/^(\S+) pin (\d+) \((.+)\) is floating: (a 74LS input reads high|a CMOS input reads X)$/, (m, p, n, q, r) => `${p} pino ${n} (${q}) está a flutuar: ${READS[r]}`],
  // (a monostable's resistor and capacitor, #9237: core/circuit-pulse.js)
  [/^(\S+): (it|its) (.+)\. The length of its pulse on pin (\d+) \((.+)\) is not known: it reads X$/, (m, p, it, w, n, q) => `${p}: ${PULSE(`${it} ${w}`)}. A duração do seu impulso no pino ${n} (${q}) não é conhecida: lê X`],
  [/^(\S+) \((.+)\): a resistor and a capacitor time its pulse, and a device has neither: in it, its pulse never starts$/, '$1 ($2): uma resistência e um condensador dão a duração ao seu impulso, e um dispositivo não tem nem uma nem outro: nele, o impulso nunca começa'],
  // (a graphic OLED's lines, #5336)
  [/^(\S+)'s (SCL|SDA) \(pin (\d)\) has no pull-up: the I²C bus's lines are released high by a pull-up each$/, (m, p, n, k) => `O ${n} (pino ${k}) de ${p} não tem pull-up: as linhas do bus I²C são soltas a 1 por um pull-up cada`],
  // (a character LCD's RW, #5330)
  [/^(\S+)'s RW \(pin 5\) is not on GND: its reads are not simulated \(tie it low, as LiquidCrystal's wiring does\)$/, (m, p) => `O RW (pino 5) de ${p} não está no GND: as suas leituras não são simuladas (ligue-o a 0, como a ligação da LiquidCrystal)`],
  // (a buzzer, #5454: its checks and a tone no one hears)
  [/^(\S+) \((.+)\): its − \(pin (\d)\) is not on the supply's −: it never sounds$/, (m, p, v, k) => `${p} (${v}): o seu − (pino ${k}) não está no − da fonte: nunca soa`],
  [/^(\S+)'s \+ \(pin (\d)\) is driven by nothing: it stays silent$/, (m, p, k) => `O + (pino ${k}) de ${p} não é conduzido por nada: fica em silêncio`],
  [/^(\S+)'s ((?:IN\d, )*IN\d) (?:is|are) driven by nothing: it never turns$/, (m, p, ins) => `${ins} de ${p} não são conduzidos por nada: nunca roda`],
  [/^(\S+)'s ((?:IN\d, )*IN\d) (?:is|are) driven by nothing: its coils' cycle is not whole$/, (m, p, ins) => `${ins} de ${p} ${ins.includes(',') ? 'não são conduzidos' : 'não é conduzido'} por nada: o ciclo das suas bobinas não fica completo`],
  [/^(\S+): a jump of (\d) half steps: its rotor cannot follow it \(in order: A, AB, B, BC, C, CD, D, DA\)$/, (m, p, n) => `${p}: um salto de ${n} meios passos: o rotor não o consegue seguir (por ordem: A, AB, B, BC, C, CD, D, DA)`],
  [/^(\S+): steps ([\d.]+) ms apart: a 28BYJ-48 follows one every 1 ms at most, it stalls$/, (m, p, ms) => `${p}: passos a ${ms} ms uns dos outros: um 28BYJ-48 segue no máximo um a cada 1 ms, e fica parado`],
  [/^(\S+)'s ((?:SCK|MOSI|CS)(?:, (?:MOSI|CS))*) (?:is|are) driven by nothing: no host talks to it$/, (m, p, ins) => `${ins} de ${p} ${ins.includes(',') ? 'não são conduzidos' : 'não é conduzido'} por nada: nenhum anfitrião fala com ele`],
  [/^(\S+): only (\d+) clocks with CS high before its first command: an SD card needs 74 or more$/, (m, p, n) => `${p}: só ${n} relógios com CS a 1 antes do seu primeiro comando: um cartão SD precisa de 74 ou mais`],
  [/^card (off|idle|ready)$/, (m, s) => `cartão ${{ off: 'desligado', idle: 'em espera', ready: 'pronto' }[s]}`],
  [/^(\d+) written$/, (m, n) => `${n} escrito(s)`],
  [/^read block (\d+)$/, (m, n) => `bloco ${n} lido`],
  [/^wrote block (\d+)$/, (m, n) => `bloco ${n} escrito`],
  [/^(\S+): a tone of (\d+) Hz: a person hears 20 Hz to 20 kHz$/, (m, p, hz) => `${p}: um tom de ${hz} Hz: uma pessoa ouve de 20 Hz a 20 kHz`],
  [/^(\S+): a start of ([\d.]+) ms: a (DHT\d\d)'s is ([\d.]+) ms or more$/, (m, p, ms, d, min) => `${p}: um início de ${ms} ms: o de um ${d} é de ${min} ms ou mais`],
  [/^(\S+): read ([\d.]+) s after its last read or its power-on: a (DHT\d\d) answers once every (\d) s$/, (m, p, s, d, n) => `${p}: lido ${s} s depois da última leitura ou de ligado: um ${d} responde uma vez a cada ${n} s`],
  [/^(\S+)'s Trig \(pin (\d)\) is driven by nothing: it never measures$/, (m, p, k) => `O Trig (pino ${k}) de ${p} não é conduzido por nada: nunca mede`],
  [/^(\S+): a trigger of ([\d.]+) µs: an HC-SR04's is 10 µs or more$/, (m, p, us) => `${p}: um disparo de ${us} µs: o de um HC-SR04 é de 10 µs ou mais`],
  // (a servo's signal, #5347)
  [/^(\S+)'s signal \(pin (\d)\) is driven by nothing: its arm stays where it is$/, (m, p, k) => `O sinal (pino ${k}) de ${p} não é conduzido por nada: o seu braço fica onde está`],
  // (the analog parts' titles, #5382: as part-function.js says them)
  [/^Resistor$/, 'Resistência'], [/^Capacitor$/, 'Condensador'], [/^Potentiometer$/, 'Potenciómetro'],
  // (an LED with too much current, #5382)
  [/^(\S+?)( \(its LED (\d+)\))?: (\d+) mA through it, more than an LED takes \((\d+) mA\): a current-limiting resistor is missing in series \(about (\d+) Ω from 5 V\)$/,
    (m, p, x, k, i, max, r) => `${p}${x ? ` (o seu LED ${k})` : ''}: ${i} mA através dele, mais do que um LED aguenta (${max} mA): falta uma resistência limitadora de corrente em série (cerca de ${r} Ω a partir de 5 V)`],
  [/^(\S+) \((.+)\) joins nothing$/, (m, p, d) => `${p} (${partTitle(d)}) não liga a nada`],
  // (a board, a shield or an instrument on a circuit other than the bench, #6809: the Check's warning, a placing refused)
  [/^(?:(\S+) \((.+)\)|(.+)): only the project's bench \(bench\.circ\.json\) and its circuits hold boards, shields and instruments, not a device's circuit \((.+)\)$/,
    (m, p, d, t, c) => `${p ? `${p} (${d})` : t}: só a bancada do projeto (bench.circ.json) e os seus circuitos têm placas, shields e instrumentos, não o circuito de um dispositivo (${c})`],
  // (the project's bench placed as a chip, #7780: core/circuit-modules.js BENCH_NOT_MODULE, alone (its row's tip), a placing
  // refused, the Check's error)
  [/^(?:(.+): )?the project's bench is its root, not a module: no circuit nor schematic holds it$/,
    (m, who) => `${who ? `${who}: ` : ''}a bancada do projeto é a sua raiz, não um módulo: nenhum circuito nem esquemático a tem`],
  // (a circuit holding devices placed where it may not go, #7716: core/bench-flatten.js subCircuitRefusal)
  [/^(\S+): it holds devices, which a device's circuit holds none of \((.+)\)$/, '$1: tem dispositivos, e o circuito de um dispositivo não tem nenhum ($2)'],
  [/^(\S+): it holds devices and is not in the Library: a Library circuit places it once for each of its placements; move it to the Library first$/,
    '$1: tem dispositivos e não está na Biblioteca: um circuito da Biblioteca coloca-o uma vez por cada uma das suas colocações; mova-o primeiro para a Biblioteca'],
  [/^(\S+): it holds devices and is placed already \((.+)\): move it to the Library to place it again$/,
    (m, c, at) => `${c}: tem dispositivos e já está colocado (${at.replace(/ in /g, ' em ')}): mova-o para a Biblioteca para o colocar de novo`],
  [/^(\S+) never lights: its anode and its cathode are joined$/, '$1 nunca acende: o seu ânodo e o seu cátodo estão ligados'],
  [/^(\S+) never lights: it is the wrong way round \((.+)\)$/, (m, p, w) => `${p} nunca acende: está ao contrário (${w.replace("its anode on the supply's −", 'o seu ânodo no − da fonte').replace("its cathode on the supply's +", 'o seu cátodo no + da fonte')})`],
  [/^(\S+) never lights: its common cathode is on the supply's \+ \(a common anode display's place\)$/, '$1 nunca acende: o seu cátodo comum está no + da fonte (o lugar de um mostrador de ânodo comum)'],
  [/^(\S+) never lights: its common anode is on the supply's − \(a common cathode display's place\)$/, '$1 nunca acende: o seu ânodo comum está no − da fonte (o lugar de um mostrador de cátodo comum)'],
  // (a KiCad part modelled by a module of the project, #4283, #4284: `<id> (<value>): …`)
  [/^(\S+ \(.+?\)): no module '(.*)' in the project$/, "$1: não há nenhum módulo '$2' no projeto"],
  // (a drawing of the bench refused, #8219: its reason, Silinx's own, translated; the simulator's as it is)
  [/^(\S+ \(.+?\)): its module (\S+) cannot run in Try it: (its generics|its parameters): a drawing of the bench runs by its own engine, which takes none, and has no HDL \(#8219\)$/,
    (m, who, mod, what) => `${who}: o seu módulo ${mod} não pode correr no Experimentar: ${what === 'its generics' ? 'os seus genéricos' : 'os seus parâmetros'}: um desenho da bancada corre pelo seu próprio motor, que não os aceita, e não tem HDL (#8219)`],
  [/^(\S+ \(.+?\)): its module (\S+) cannot run in Try it: ([\s\S]+)$/, '$1: o seu módulo $2 não pode correr no Experimentar: $3'],   // (the simulator's reason as it is)
  [/^(\S+ \(.+?\)): its module (\S+) has no port (\S+) \(its pin (\S+)\)$/, '$1: o seu módulo $2 não tem nenhum porto $3 (o seu pino $4)'],
  [/^(\S+ \(.+?\)): its pin (\S+) \((.+)\) is an (input|output), its module (\S+)'s port (\S+) (an input|an output|\S+)$/,
    (m, p, n, q, k, d, x, l) => `${p}: o seu pino ${n} (${q}) é ${IO[k]}, o porto ${x} do seu módulo ${d} ${IO[l.replace(/^an /, '')] ?? l}`],
  [/^(\S+ \(.+?\)): its module (\S+)'s port (\S+) is (\d+) bits wide, a pin one$/, '$1: o porto $3 do seu módulo $2 tem $4 bits, um pino tem um'],
  [/^(\S+ \(.+?\)): its module (\S+)'s port (\S+) has no pin$/, '$1: o porto $3 do seu módulo $2 não tem pino'],
  // (Part Info, #8289: core/part-datasheet.js)
  [/^toggle$/, 'inverte'],   // (a function table's output, core/ic-tables.js: a pattern, 'toggle' a name a user may give)
  [/^(Input|Output) of gate (\d+)$/, (m, k, n) => `${k === 'Input' ? 'Entrada' : 'Saída'} da porta ${n}`],
  [/^Enable of gate (\d+) \(active (high|low)\)$/, (m, n, a) => `Ativação da porta ${n} (ativa a ${a === 'high' ? '1' : '0'})`],
  [/^(Clock|Output|Input|Clear input|Preset input|Data input|Enable input|Load input|Set input|Reset input) \(active low\)$/, (m, k) => `${PIN_FN[k]} (ativa a 0)`],
  [/^package pin (\S+)$/, 'pino $1 do encapsulamento'], [/^Supply pins: (.+)$/, 'Pinos de alimentação: $1'],
  [/^Typical propagation delay: (\S+) ns$/, 'Atraso de propagação típico: $1 ns'], [/^An input left open reads (\S+)$/, 'Uma entrada deixada aberta lê $1'],
  [/^([\s\S]+): simulated by its model, in Try it and in the circuit's HDL\.$/, "$1: simulada pelo seu modelo, no Experimentar e no HDL do circuito."],
  // (a part's tip in the parts panel whose title TITLE has not, #8507: the sensors, the passive parts, the instruments…;
  // its name translated as the part's own, the last of the tips' patterns)
  // (Convert to Schematic of a circuit, #3901: core/circuit-to-sch.js, core/circuit-to-sch-apply.js)
  [/^Circuit '(.+)' -> schematic (\S+) \(module '(.+)', (\d+) palette symbols? and (\d+) module symbols?; not linked to the circuit\)\.$/,
    "Circuito '$1' -> esquemático $2 (módulo '$3', $4 símbolo(s) da paleta e $5 símbolo(s) de módulo; não ligado ao circuito)."],
  [/^(\S+)\/: the FPGA's folder made, its constraints file (\S+) empty, so the root's src\/ is the bench's \(#8939\)$/,
    '$1/: a pasta da FPGA criada, o seu ficheiro de restrições $2 vazio, para que a src/ da raiz seja a da bancada (#8939)'],
  [/^(\S+) written: the (\S+)'s logic, the module of its symbol\.$/, '$1 escrito: a lógica do $2, o módulo do seu símbolo.'],
  [/^the circuit '(.+)' has no LED nor display: a schematic of it would have no output$/, "o circuito '$1' não tem LED nem mostrador: um esquemático dele não teria saídas"],
  [/^(\S+) joins two nets (both driven|that no output nor supply drives itself) \((.+); (.+)\): (a contact on an open collector's line|contacts in series) cannot be converted$/,
    (m, p, w, a, b, c) => `${p} liga duas redes ${w === 'both driven' ? 'ambas comandadas' : 'que nenhuma saída nem a fonte comanda diretamente'} (${pins(a)}; ${pins(b)}): ${c === 'contacts in series' ? 'contactos em série não podem ser convertidos' : 'um contacto na linha de um coletor aberto não pode ser convertido'}`],
  [/^(\S+) \((.+)\) drives its pins both ways: only one with its direction and enable fixed \(on the supply\) is converted$/,
    '$1 ($2) comanda os seus pinos nos dois sentidos: só um com a direção e a ativação fixas (na fonte) é convertido'],
  [/^(\S+) \((.+)\): its module '(.+)' is not in the project$/, "$1 ($2): o seu módulo '$3' não está no projeto"],
  [/^(\S+) \((.+)\) cannot be converted, and the circuit's logic reads its pin (.+)$/, (m, p, v, q) => `${p} (${partTitle(v)}) não pode ser convertido, e a lógica do circuito lê o seu pino ${q}`],
  [/^(\S+) \((.+)\) is not converted: the schematic is the circuit's logic without it$/, (m, p, v) => `${p} (${partTitle(v)}) não é convertido: o esquemático é a lógica do circuito sem ele`],
  [/^(\S+) \((.+)\) is not converted: no LED nor display depends on its outputs$/, '$1 ($2) não é convertido: nenhum LED nem mostrador depende das suas saídas'],
  [/^the net of (.+) (is floating|floats while its contacts are open): the schematic reads it high \(VCC\)(, where a CMOS input reads X)?$/,
    (m, q, w, x) => `a rede de ${pins(q)} ${w === 'is floating' ? 'está a flutuar' : 'flutua enquanto os seus contactos estão abertos'}: o esquemático lê-a a 1 (VCC)${x ? ', onde uma entrada CMOS lê X' : ''}`],
  [/^(.+): click it, then the drawing \(Esc: done\)$/, (m, t) => `${partTitle(t)}: clique nela e depois no desenho (Esc: terminar)`],
];
// a part's title in Portuguese: the dictionary's, else a pattern's whole match's (Resistor), else its name as it is
function partTitle(t) {
  if (CIRCUIT_PT[t]) return CIRCUIT_PT[t];
  const p = CIRCUIT_PT_PATTERNS.find(([re]) => re.source !== '^(.+): click it, then the drawing \\(Esc: done\\)$' && re.test(t) && t.match(re)[0] === t);
  return p ? t.replace(p[0], p[1]) : t;
}
const PIN_FN = { Clock: 'Relógio', Output: 'Saída', Input: 'Entrada', 'Clear input': 'Entrada de limpeza', 'Preset input': 'Entrada de preset', 'Data input': 'Entrada de dados',
  'Enable input': 'Entrada de ativação', 'Load input': 'Entrada de carga', 'Set input': 'Entrada de set', 'Reset input': 'Entrada de reset' };
// (a list of pins, a net's: core/circuit-check.js pinText, core/circuit-net.js netText: "U1 1Y and U2 1Y", "U1 pin 14 (VCC)")
const pins = (s) => s.replace(/ pin (\d+) \(/g, ' pino $1 (').replace(/ and /g, ' e ').replace(/the supply's ([+−])/g, 'o $1 da fonte');
const IO = { input: 'uma entrada', output: 'uma saída' };
const HOW = { pressed: 'premido', on: 'ligado', off: 'desligado', turned: 'rodado' };
// why a monostable's pulse has no length (#9237)
const TAKES = (s) => s.replace(/ or more$/, ' ou mais').replace(/^up to /, 'até ').replace(' to ', ' a ');
const PULSE = (s) => [
  [/^its pin (\d+) \((.+)\) is driven: only its timing resistor, to the supply's \+, and its capacitor go there$/, (m, n, q) => `o seu pino ${n} (${q}) é conduzido: só lá ligam a sua resistência de temporização, ao + da fonte, e o seu condensador`],
  [/^it has no timing resistor: one goes from its pin (\d+) \((.+)\) to the supply's \+$/, (m, n, q) => `não tem resistência de temporização: liga-se uma do seu pino ${n} (${q}) ao + da fonte`],
  [/^it has no timing capacitor: one goes between its pin (\d+) \((.+)\) and its pin (\d+) \((.+)\)$/, (m, n, q, k, r) => `não tem condensador de temporização: liga-se um entre o seu pino ${n} (${q}) e o seu pino ${k} (${r})`],
  [/^its timing (resistor|capacitor) is (.+): its data sheet takes (.+)$/, (m, k, v, t) => `${k === 'resistor' ? 'a sua resistência' : 'o seu condensador'} de temporização é de ${v}: a folha de dados aceita ${TAKES(t)}`],
  [/^its pulse would last (.+): its data sheet takes (.+)$/, (m, v, t) => `o seu impulso duraria ${v}: a folha de dados aceita ${TAKES(t)}`],
].reduce((o, [re, f]) => (re.test(s) ? s.replace(re, f) : o), s);
const READS = { 'a 74LS input reads high': 'uma entrada 74LS lê 1', 'a CMOS input reads X': 'uma entrada CMOS lê X' };
