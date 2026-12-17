// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A simulation's coverage in Portuguese (#8661, web/js/i18n-coverage.js): its report's labels, its status line's fields,
// its document's title, and its console's lines as core/coverage.js says them (the summary, every warning), translated
// whole, the design's names kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t } = await import('../web/js/i18n.js');

test('#8661 the Coverage report\'s labels, title and status line in Portuguese', () => {
  assert.deepEqual(['Coverage Report', 'Statements', 'Branches', 'Toggles', 'States', 'Transitions', 'Cover points', 'Instance', 'Refresh', 'Design under test',
    'Lines never run', 'Branches never taken', 'Toggles never seen', 'States never reached', 'Transitions never taken', 'Cover points never reached', 'Everything covered'].map(t),
  ['Relatório de Cobertura', 'Instruções', 'Ramos', 'Comutações', 'Estados', 'Transições', 'Pontos de cobertura', 'Instância', t('Refresh'), 'Projeto em teste',
    'Linhas nunca executadas', 'Ramos nunca tomados', 'Comutações nunca vistas', 'Estados nunca alcançados', 'Transições nunca tomadas', 'Pontos de cobertura nunca alcançados', 'Tudo coberto']);
  assert.notEqual(t('Refresh'), 'Refresh');
  assert.equal(t('Coverage (tb_traffic)'), 'Cobertura (tb_traffic)');
  assert.deepEqual(['Statements 61%', 'Cover points 100%', 'States 0%'].map(t), ['Instruções 61%', 'Pontos de cobertura 100%', 'Estados 0%']);
});

test('#8661 the console\'s lines: the summary and every warning, the design\'s names kept', () => {
  assert.equal(t('Coverage of tb: statements 8/10 (80%), branches 8/10 (80%), toggles 5/6 (83%), states 3/4 (75%), transitions 3/4 (75%), cover points 1/2 (50%)'),
    'Cobertura de tb: instruções 8/10 (80%), ramos 8/10 (80%), comutações 5/6 (83%), estados 3/4 (75%), transições 3/4 (75%), pontos de cobertura 1/2 (50%)');
  assert.equal(t('Coverage of tb: nothing to cover'), 'Cobertura de tb: nada a cobrir');
  assert.equal(t('WARNING: cover point nowhere (tb.vhd line 14) is on no statement: it is not counted'),
    'AVISO: o ponto de cobertura nowhere (tb.vhd linha 14) não está em nenhuma instrução: não é contado');
  assert.equal(t('WARNING: cover point busy_floating (basys2/sim/tb.vhd line 11) was never reached in tb'),
    'AVISO: o ponto de cobertura busy_floating (basys2/sim/tb.vhd linha 11) nunca foi alcançado em tb');
  assert.equal(t('WARNING: state err of st in tb.u never reached'), 'AVISO: o estado err de st em tb.u nunca foi alcançado');
  assert.equal(t('WARNING: states s_walk, s_night of state_reg in tb_traffic.uut.u_fsm never reached'),
    'AVISO: os estados s_walk, s_night de state_reg em tb_traffic.uut.u_fsm nunca foram alcançados');
  assert.equal(t('Never run in the simulation (its Coverage report)'), 'Nunca executada na simulação (o seu Relatório de Cobertura)');
});

test('#8829 covergroups in the Coverage report and the console, in Portuguese', () => {
  assert.deepEqual(['Functional coverage (covergroups)', 'Group / coverpoint', 'Bins hit', 'Coverage', 'Bins never hit', 'Covergroup bins 75%'].map(t),
    ['Cobertura funcional (covergroups)', 'Grupo / coverpoint', 'Bins atingidos', 'Cobertura', 'Bins nunca atingidos', 'Bins dos covergroups 75%']);
  assert.equal(t('Coverage of tb: statements 8/10 (80%), covergroup bins 9/12 (75%)'), 'Cobertura de tb: instruções 8/10 (80%), bins dos covergroups 9/12 (75%)');
  assert.equal(t('WARNING: covergroup cg in tb: bin c_op.auto[7] never hit'), 'AVISO: covergroup cg em tb: o bin c_op.auto[7] nunca foi atingido');
  assert.equal(t('WARNING: covergroup cg: bins c_op.auto[6], c_data.high never hit'), 'AVISO: covergroup cg: os bins c_op.auto[6], c_data.high nunca foram atingidos');
});
