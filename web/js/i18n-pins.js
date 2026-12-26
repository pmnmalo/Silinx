// Portuguese strings of I/O Pin Planning's Board view (#2694, web/js/pinplanner-board.js; its Ports panel,
// pinplanner-ports.js, #2715; the console's lines stay in English, as every process's), merged into the dictionary of i18n.js.
export const PINS_PT = {
  'The assignments as a table': 'As atribuições numa tabela',
  // (its Text view and its Check, #5642)
  'The constraints file as text': 'O ficheiro de restrições em texto',
  'Check the constraints file: its syntax, the top module\'s ports, the board\'s pins (Check Constraints)': 'Verificar o ficheiro de restrições: a sintaxe, os portos do módulo de topo, os pinos da placa (Verificar Restrições)',
  'Drag the ports onto the parts of the board': 'Arraste os portos para as peças da placa',
  'Drag it onto a part of the board or a row of Board Resources': 'Arraste-o para uma peça da placa ou uma linha de Recursos da Placa',
  'Ports': 'Portos',
  'Collapse the Ports panel': 'Recolher o painel dos portos',
  'Expand the Ports panel': 'Expandir o painel dos portos',
  'Show / hide the ports panel': 'Mostrar / esconder o painel dos portos',
  '☰ Ports': '☰ Portos',
  'Expand its bits': 'Expandir os seus bits',
  'Collapse its bits': 'Recolher os seus bits',
  'Remove it from its pin': 'Retirá-lo do seu pino',
  'Remove its bits from their pins': 'Retirar os seus bits dos seus pinos',
};

export const PINS_PT_PATTERNS = [
  [/^LEDs on (.+) \(a breadboard\)$/, 'LEDs em $1 (uma placa de ensaio)'],   // (a board's LEDs that are a header's, #8770)
  // (a part on another part's pins, #10932: core/boards-*.js `spare`)
  [/^Switches 4 to 7, only if the design does not use the LEDs on these pins$/, 'Interruptores 4 a 7, só se o projeto não usar os LEDs nestes pinos'],
  [/^Switches 4 to 7, only if the design does not use the LEDs and buttons on these pins$/, 'Interruptores 4 a 7, só se o projeto não usar os LEDs e os botões nestes pinos'],
  [/^Serial port, only if the design does not use the switches on these pins$/, 'Porta série, só se o projeto não usar os interruptores nestes pinos'],
  [/^Serial port, only if the design does not use the LEDs on these pins$/, 'Porta série, só se o projeto não usar os LEDs nestes pinos'],
  [/^Buttons 2 and 3, only if the design does not use the LEDs on these pins$/, 'Botões 2 e 3, só se o projeto não usar os LEDs nestes pinos'],
  [/^LEDs 3 to 7, only if the design does not use the button, LEDs and switches on these pins$/, 'LEDs 3 a 7, só se o projeto não usar o botão, os LEDs e os interruptores nestes pinos'],
  [/^LEDs 5 to 7, only if the design does not use the switches on these pins$/, 'LEDs 5 a 7, só se o projeto não usar os interruptores nestes pinos'],
  [/^Switches 1 to 3, only if the design does not use the LEDs on these pins$/, 'Interruptores 1 a 3, só se o projeto não usar os LEDs nestes pinos'],
  [/^Decimal point, only if the design does not use the LED on this pin$/, 'Ponto decimal, só se o projeto não usar o LED neste pino'],
  [/^Remove (\S+) from its pin$/, 'Retirar $1 do seu pino'],
];
