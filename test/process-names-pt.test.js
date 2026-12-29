// #11522: a process of a bench's device named in the console's lines in Portuguese: the process's name as a device alone's, the device's as it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// (the interface in Portuguese: i18n.js reads its language as it loads)
globalThis.localStorage = { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} };
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

test('#11522 every form of a process\'s lines: header, end, failure, stop', () => {
  for (const [en, pt] of [
    ['Started : "Implement Design (aa)".', 'Iniciado : "Implementar Projeto (aa)".'],
    ['Process "Implement Design (aa)" completed successfully', 'Processo "Implementar Projeto (aa)" concluído com sucesso'],
    ['Process "Back-annotate Pin Locations (aa)" completed successfully with 2 warning(s)', 'Processo "Anotar a Localização dos Pinos (aa)" concluído com sucesso com 2 aviso(s)'],
    ['Process "Implement Design (aa)" failed', 'Processo "Implementar Projeto (aa)" falhou'],
    ['Process "Implement Design (aa)" stopped: Check Syntax found errors (see the Errors tab).', 'Processo "Implementar Projeto (aa)" parado: Verificar Sintaxe encontrou erros (veja o separador Erros).'],
    ['Process "Implement Design (aa)" stopped: aa is no longer on the bench.', 'Processo "Implementar Projeto (aa)" parado: aa já não está na bancada.'],
    // (as before: a device alone's; a name whose own words are in brackets, alone and of a device; a Build; a name with no translation)
    ['Started : "Implement Design".', 'Iniciado : "Implementar Projeto".'],
    ['Started : "Build (uno)".', 'Iniciado : "Construir (uno)".'],
    ['Started : "Made Up (aa)".', 'Iniciado : "Made Up (aa)".'],
  ]) assert.equal(t(en), pt);
  const own = t('View Implemented Design (FPGA)');
  assert.notEqual(own, 'View Implemented Design (FPGA)');
  assert.equal(t('Started : "View Implemented Design (FPGA)".'), `Iniciado : "${own}".`);
  assert.equal(t('Started : "View Implemented Design (FPGA) (aa)".'), `Iniciado : "${own} (aa)".`);
});
