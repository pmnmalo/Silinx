// The texts a user reads say device, not node (#10939): the commands Simulate Device and Program Device, their console lines
// under Simulation and in Portuguese, Check Bench's messages on a device's kind in English and in Portuguese.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runName } from '../core/bench-alone.js';
import { langError } from '../core/bench-layout.js';

globalThis.addEventListener ??= () => {};
const { sourceOf } = await import('../web/js/messages.js');
const { t, setLanguage, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;
// (Portuguese: with no page, a document that holds the language alone)
const translate = (text, l) => {
  const had = globalThis.document;
  globalThis.document = { documentElement: {}, body: null, querySelectorAll: () => [] };
  try { setLanguage(l); return t(text); } finally { setLanguage('en'); if (had) globalThis.document = had; else delete globalThis.document; }
};
const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('#10939 no text nor comment of the product or its documents names Simulate Node or Program Node', () => {
  const files = execFileSync('git', ['ls-files', 'core', 'server', 'web/js', 'web/css', 'docs', 'README.md'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
    .filter((f) => /\.(m?js|css|md)$/.test(f) && !f.startsWith('docs/audits/'));
  assert.ok(files.length > 500, `${files.length} files read`);
  const old = /(Simulate|Program) Node(?![\w.])|(Programar|Simular)( o)? Nó(?!\w)/;
  assert.match('its Program Node', old);
  assert.deepEqual(files.filter((f) => old.test(fs.readFileSync(`${ROOT}/${f}`, 'utf8'))), []);
});

test('#10939 a device\'s run: its name, its console lines under Simulation, in Portuguese', () => {
  assert.deepEqual([runName('Simulate', ['uno']), runName('Simulate', ['uno', 'fpga']), runName('Simulate', null)], ['Simulate Device uno', 'Simulate Bench', 'Simulate Bench']);
  for (const l of ['Simulate Device uno: compiling…', 'ERROR: Simulate Device uno: x', 'WARNING: Simulate Device uno: x', 'Simulate Bench: compiling…']) assert.equal(sourceOf(l), 'sim', l);
  const pt = {
    'Simulate Device': 'Simular Dispositivo', 'Program Device': 'Programar Dispositivo',
    'Simulate Device uno: compiling…': 'Simular Dispositivo uno: a compilar…',
    'Program Device: the bench is not open': 'Programar Dispositivo: a bancada não está aberta',
  };
  for (const [en, p] of Object.entries(pt)) assert.equal(translate(en, 'pt'), p);
});

test('#10939 a device\'s kind in the bench\'s messages, in Portuguese', () => {
  const pt = {
    [langError('circuit', 'c')]: 'um circuito não tem linguagem de base',
    [langError('fpga', 'c')]: "'c' não é a linguagem de base de uma FPGA: vhdl, verilog",
    "w: uno.Serial is its board's USB serial port: link it to a serial terminal (b.uart is an fpga device's)": 'w: uno.Serial é a porta série USB da sua placa: ligue-a a um terminal série (b.uart é de um dispositivo FPGA)',
    "w: uno.Serial is its board's USB serial port: link it to a serial terminal (b.uart is an mcu device's)": 'w: uno.Serial é a porta série USB da sua placa: ligue-a a um terminal série (b.uart é de um dispositivo microcontrolador)',
    "uno (Microcontroller) has no field 'top' (id, board)": "uno (microcontrolador) não tem o campo 'top' (id, board)",
    "bench: its circuit's A1 (Arduino Uno) names no device: its label, mega, is to be a device's id": 'bench: A1 (Arduino Uno) do seu circuito não nomeia nenhum dispositivo: a sua etiqueta, mega, tem de ser o nome de um dispositivo',
    "bench: its circuit's A1 is an Arduino Nano, the device uno is on arduino-uno": 'bench: A1 do seu circuito é Arduino Nano, mas o dispositivo uno está em arduino-uno',
    "bench: its circuit's A1 is an Arduino Nano, the device pc is a terminal": 'bench: A1 do seu circuito é Arduino Nano, mas o dispositivo pc é um terminal',
    "bench: its circuit's U1 is a XC3S250E CP132, the device fpga is on its chip XC3S500E-FG320": 'bench: U1 do seu circuito é XC3S250E CP132, mas o dispositivo fpga está no seu chip XC3S500E-FG320',
    "bench: its circuit's B1 is a Basys2, the device fpga is on no board": 'bench: B1 do seu circuito é Basys2, mas o dispositivo fpga não tem placa',
  };
  for (const [en, p] of Object.entries(pt)) assert.equal(translate(en, 'pt'), p);
});
