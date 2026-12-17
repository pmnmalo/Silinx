// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Portuguese strings of a simulation's coverage (#8661): its Coverage report (web/js/coverage-view.js), its process, its
// marks' tips and its console's lines (core/coverage.js's summary and warnings, said by web/js/coverage-ui.js), merged into
// the dictionary of i18n.js. The design's names (instances, states, signals, files) are never translated.
const KIND_PT = { statements: 'instruções', branches: 'ramos', toggles: 'comutações', states: 'estados', transitions: 'transições', 'cover points': 'pontos de cobertura', 'covergroup bins': 'bins dos covergroups' };
// the summary's parts: "statements 8/10 (80%), branches …"
const parts = (s) => s.replace(/(statements|branches|toggles|states|transitions|cover points|covergroup bins) (\d+\/\d+ \(\d+%\))/g, (m, k, v) => `${KIND_PT[k]} ${v}`);

export const COVERAGE_PT = {
  'Coverage Report': 'Relatório de Cobertura',
  'Make the report again from the simulation as it is now': 'Fazer o relatório de novo a partir da simulação tal como está agora',
  Statements: 'Instruções', Branches: 'Ramos', Toggles: 'Comutações', 'Cover points': 'Pontos de cobertura',
  'Design under test': 'Projeto em teste', 'The test bench: not counted in the totals': 'A bancada de teste: não contada nos totais',
  'Lines never run': 'Linhas nunca executadas', 'Branches never taken': 'Ramos nunca tomados', 'Toggles never seen': 'Comutações nunca vistas',
  'States never reached': 'Estados nunca alcançados', 'Transitions never taken': 'Transições nunca tomadas',
  'Cover points never reached': 'Pontos de cobertura nunca alcançados', 'Everything covered': 'Tudo coberto',
  'Never run in the simulation (its Coverage report)': 'Nunca executada na simulação (o seu Relatório de Cobertura)',
  'Functional coverage (covergroups)': 'Cobertura funcional (covergroups)', 'Group / coverpoint': 'Grupo / coverpoint', 'Bins hit': 'Bins atingidos',
  Coverage: 'Cobertura', 'Bins never hit': 'Bins nunca atingidos',
};

export const COVERAGE_PT_PATTERNS = [
  [/^Coverage \((.+)\)$/, 'Cobertura ($1)'],
  [/^(Statements|Branches|Toggles|States|Transitions|Cover points) (\d+)%$/, (m, k, n) => `${{ Statements: 'Instruções', Branches: 'Ramos', Toggles: 'Comutações', States: 'Estados', Transitions: 'Transições', 'Cover points': 'Pontos de cobertura' }[k]} ${n}%`],
  // core/coverage.js's summary and warnings
  [/^Coverage of (\S+): nothing to cover$/, 'Cobertura de $1: nada a cobrir'],
  [/^Coverage of (\S+): (.+)$/, (m, top, rest) => `Cobertura de ${top}: ${parts(rest)}`],
  [/^WARNING: cover point (\S+) \((\S+) line (\d+)\) is on no statement: it is not counted$/, 'AVISO: o ponto de cobertura $1 ($2 linha $3) não está em nenhuma instrução: não é contado'],
  [/^WARNING: cover point (\S+) \((\S+) line (\d+)\) was never reached in (\S+)$/, 'AVISO: o ponto de cobertura $1 ($2 linha $3) nunca foi alcançado em $4'],
  [/^WARNING: state (\S+) of (\S+) in (\S+) never reached$/, 'AVISO: o estado $1 de $2 em $3 nunca foi alcançado'],
  [/^WARNING: states (.+) of (\S+) in (\S+) never reached$/, 'AVISO: os estados $1 de $2 em $3 nunca foram alcançados'],
  [/^Covergroup bins (\d+)%$/, 'Bins dos covergroups $1%'],
  [/^WARNING: covergroup (\S+)(?: in (\S+))?: bin (.+) never hit$/, (m, g, s, b) => `AVISO: covergroup ${g}${s ? ` em ${s}` : ''}: o bin ${b} nunca foi atingido`],
  [/^WARNING: covergroup (\S+)(?: in (\S+))?: bins (.+) never hit$/, (m, g, s, b) => `AVISO: covergroup ${g}${s ? ` em ${s}` : ''}: os bins ${b} nunca foram atingidos`],
];
