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
  [/^Remove (\S+) from its pin$/, 'Retirar $1 do seu pino'],
];
