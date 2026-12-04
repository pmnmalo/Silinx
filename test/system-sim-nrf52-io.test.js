// A micro:bit node's input and output (#6646's phase 3, core/microbit-python-io.js, core/microbit-radio.js): music (its
// notes' frequencies and times against modmusic.c's periods, tempo and articulation; its built-in tunes; pitch; stop; a
// tune while the program goes on; the speaker off), uart (USB, its console; on its pins to a terminal both ways), i2c and
// spi (their defaults, their errors as the micro:bit port's), the microphone (its events at its thresholds), radio (two
// micro:bits: strings and bytes, a group that does not hear, the queue, the length, the errors), audio's frames said not
// played (its sounds: test/microbit-audio.test.js).
// Each run asserts no warnings.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSystem, systemReport, disposeSystem } from '../core/system-run.js';
import { engineOf } from '../core/system-contract.js';
import { TUNE_LENGTHS } from '../core/microbit-python-io.js';
import { SOUND_THRESHOLDS } from '../core/microbit-sense.js';

before(async () => { await import('../server/esp32-spawn.js'); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const mb = (id, more = {}) => ({ id, kind: 'mcu', board: 'microbit-v2', lang: 'micropython', firmware: `${id}/main.py`, interfaces: [], ...more });
const SYS = (nodes, links = []) => ({ format: 'silinx-system', version: 2, name: 's', nodes, links });
async function start(sys, progs) {
  const r = await prepareSystem(sys, { firmware: async (n) => progs[n.id ?? n] ?? progs[String(n).split('/')[0]] });
  assert.ok(!r.error, r.error);
  runs.push(r);
  return { r, node: id => engineOf(r.sim.nodes.get(id)) };
}
async function run1(py, ms, setup = null) {
  const s = await start(SYS([mb('mb')]), { mb: py });
  if (setup) setup(s);
  s.r.sim.run(ms * 1e9);
  const rep = systemReport(s.r);
  assert.deepEqual(rep.warnings, []);
  return { ...s, rep, out: rep.terminals['mb.repl'] };
}
// the speaker's tones as [ms, Hz]
const tones = n => n.tones.map(x => [x.t / 1e9, x.hz]);

test('#6646 music: a note\'s frequency (modmusic.c\'s periods, its octave), its time (ticks at 120 bpm, 10 ms articulation), the tempo, a rest', async () => {
  const { node, out } = await run1(['import music', 'music.play(["c4:4", "r", "a:1", "c5:2"])', 'print(music.get_tempo())', 'music.set_tempo(bpm=240)', 'music.play("e")', 'print(music.get_tempo())', ''].join('\n'), 2000);
  assert.equal(out, '(4, 120)\n(4, 240)\n');
  // (C4 3822 µs: 261 Hz for 4 ticks of 125 ms less 10; the rest's 4 ticks; A4 2273 µs: 439 Hz, 1 tick; C5 3822 >> 1: 523 Hz;
  // E at 240 bpm: its octave and length kept, 4 ticks of 62 ms less 10)
  const t = tones(node('mb'));
  assert.deepEqual(t.map(x => x[1]), [261, 0, 439, 0, 523, 0, 329, 0]);
  const d = t.slice(1).map((x, i) => Math.round(x[0] - t[i][0]));
  assert.deepEqual(d, [490, 510, 115, 10, 240, 10, 238]);
});

test('#6646 music: the built-in tunes (modmusictunes.c, their notes counted), pitch for ever then stopped, a tune while the program goes on, the speaker off', async () => {
  const names = Object.keys(TUNE_LENGTHS);
  const { node, out } = await run1(['from microbit import *', 'import music', `print([len(getattr(music, n)) for n in ${JSON.stringify(names)}])`,
    'music.pitch(1000)', 'sleep(20)', 'music.stop()', 'music.play(music.BA_DING, wait=False)', 'print("on", running_time())', 'sleep(600)',
    'speaker.off()', 'music.pitch(300, 30)', 'print(speaker.is_on())', ''].join('\n'), 1000);
  assert.equal(out, `[${Object.values(TUNE_LENGTHS).join(', ')}]\non 20\nFalse\n`);
  assert.deepEqual(names.length, 21);
  assert.deepEqual([TUNE_LENGTHS.NYAN, TUNE_LENGTHS.PRELUDE, TUNE_LENGTHS.BA_DING], [106, 64, 2]);
  // (1 kHz for 20 ms; BA_DING's B5 and E6 from 20 ms on; the speaker off: no tone, its PWM on pin0 only)
  assert.deepEqual(tones(node('mb')).map(x => x[1]), [1000, 0, 988, 0, 1319, 0]);
});

test('#6646 uart: USB, its console (written, a line typed read back); on P1 and P2 to a terminal, both ways', async () => {
  const s = await start(SYS([mb('mb', { interfaces: [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }] }), { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }],
    [{ id: 'serial', kind: 'uart', a: 'mb.UART', b: 'term.serial' }]), { mb: ['from microbit import *', 'uart.write("usb ")', 'while not uart.any():', '    sleep(1)',
    'print(uart.readline())', 'uart.init(9600, tx=pin1, rx=pin2)', 'uart.write(b">")', 'while not uart.any():', '    sleep(1)', 'print("got", uart.read())', ''].join('\n') });
  s.r.sim.run(3e9);
  s.r.terminals.get('mb.repl').send([...Buffer.from('typed\n')]);
  s.r.sim.run(10e9);
  s.r.terminals.get('term').send([...Buffer.from('k')]);
  s.r.sim.run(30e9);
  const rep = systemReport(s.r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  // (print after uart.init on the pins goes out there, as the board's, #7096)
  assert.deepEqual(rep.terminals, { 'mb.repl': "usb b'typed\\n'\n", term: ">got b'k'\n" });
});

test('#7096 print and input on the uart\'s pins once it is moved there (the board\'s REPL), back on USB after uart.init()', async () => {
  const s = await start(SYS([mb('mb', { interfaces: [{ name: 'UART', kind: 'uart', baud: 9600, frame: '8N1' }] }), { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }],
    [{ id: 'serial', kind: 'uart', a: 'mb.UART', b: 'term.serial' }]), { mb: ['from microbit import *', 'print("on usb")', 'uart.init(9600, tx=pin1, rx=pin2)',
    'print("on", "pins", sep="-")', 'name = input("name? ")', 'uart.init()', 'print("back", name)', ''].join('\n') });
  s.r.sim.run(10e9);
  s.r.terminals.get('term').send([...Buffer.from('bit\n')]);
  s.r.sim.run(40e9);
  const rep = systemReport(s.r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.deepEqual(rep.terminals, { 'mb.repl': 'on usb\nback bit\n', term: 'on-pins\nname? bit\n' });
});

test('#6646 i2c and spi: their default pins, nothing on the bus (scan empty, a read OSError ENODEV), SPI not initialised, its buffers\' lengths', async () => {
  const { out, rep } = await run1(['from microbit import *', 'print(i2c.scan())', 'try:', '    i2c.read(0x48, 2)', 'except OSError as e:', '    print("OSError", e.args[0])',
    'try:', '    spi.write(b"x")', 'except ValueError as e:', '    print(e)', 'spi.init()', 'print(len(spi.read(3)), pin13.get_mode(), pin19.get_mode())',
    'try:', '    spi.write_readinto(b"ab", bytearray(1))', 'except ValueError as e:', '    print(e)', ''].join('\n'), 60);
  assert.deepEqual(rep.errors, []);
  assert.equal(out, '[]\nOSError 19\nSPI not initialised\n3 spi i2c\nwrite and read buffers must be the same length\n');
});

test('#6646 the microphone: its level, LOUD past its threshold, QUIET under the other, was_event and get_events, set_threshold; audio\'s frames said not played', async () => {
  assert.deepEqual(SOUND_THRESHOLDS, { loud: 150, quiet: 75 });
  const { out } = await run1(['from microbit import *', 'import audio', 'print(microphone.current_event(), microphone.sound_level())', 'sleep(10)',
    'print(microphone.current_event(), microphone.sound_level(), microphone.is_event(SoundEvent.LOUD))', 'sleep(10)',
    'print(microphone.get_events())', 'print(microphone.was_event(SoundEvent.LOUD), microphone.was_event(SoundEvent.LOUD))',
    'microphone.set_threshold(SoundEvent.LOUD, 250)', 'try:', '    microphone.set_threshold(SoundEvent.CLAP, 1)', 'except ValueError as e:', '    print(e)',
    'try:', '    audio.play([b"\\x80" * 32])', 'except NotImplementedError as e:', '    print(e)', ''].join('\n'), 40, ({ r, node }) => {
    r.sim.run(5e9); node('mb').setSense('SOUND', 200);
    r.sim.run(15e9); node('mb').setSense('SOUND', 50);
  });
  assert.equal(out, ["SoundEvent('quiet') 0", "SoundEvent('loud') 200 True", "(SoundEvent('loud'), SoundEvent('quiet'))", 'True False', 'invalid sound',
    "audio.play: Silinx's micro:bit plays sounds and sound effects, not audio frames", ''].join('\n'));
});

test('#6646 radio between two micro:bits: a string and bytes received in order, their RSSI; another group hears nothing; the queue (3); the length; the errors', async () => {
  const SEND = ['import radio', 'from microbit import sleep', 'try:', '    radio.send("x")', 'except ValueError as e:', '    print(e)', 'radio.on()', 'sleep(5)',
    'radio.send("hello")', 'radio.send_bytes(b"\\x07\\x08")', 'for i in range(5):', '    radio.send(str(i))', 'radio.config(length=4)', 'radio.send_bytes(b"123456")',
    'for k, v in (("channel", 84), ("colour", 1)):', '    try:', '        radio.config(**{k: v})', '    except ValueError as e:', '        print(e)', 'try:', '    radio.config(5)', 'except TypeError as e:', '    print(e)', ''].join('\n');
  const RECV = (group) => ['import radio', 'from microbit import sleep', `radio.config(group=${group})`, 'radio.on()', 'sleep(50)', 'got = []', 'while True:',
    '    p = radio.receive_full()', '    if p is None:', '        break', '    got.append((p[0], p[1]))', 'print(got)', ''].join('\n');
  const s = await start(SYS([mb('tx'), mb('rx'), mb('other'), mb('late')]), { tx: SEND, rx: RECV(0), other: RECV(1),
    late: ['import radio', 'from microbit import sleep', 'radio.on()', 'print(radio.receive())', 'sleep(20)', 'print(radio.receive_bytes())', 'try:', '    radio.receive()', 'except ValueError as e:', '    print(e)', 'print(radio.receive(), radio.receive())', ''].join('\n') });
  s.r.sim.run(80e9);
  const rep = systemReport(s.r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['tx.repl'], "radio is not enabled\nvalue out of range for argument 'channel'\nunknown argument 'colour'\narguments must be keywords\n");
  // (its queue of 3: the first three packets kept, the others dropped; RSSI 0 dBm less 45)
  assert.equal(rep.terminals['rx.repl'], "[(b'\\x01\\x00\\x01hello', -45), (b'\\x07\\x08', -45), (b'\\x01\\x00\\x010', -45)]\n");
  assert.equal(rep.terminals['other.repl'], '[]\n');
  assert.deepEqual([s.node('tx').radio(), s.node('rx').radio()], [{ on: true, channel: 7, group: 0, sent: 8, received: 0 }, { on: true, channel: 7, group: 0, sent: 0, received: 8 }]);
  // (nothing yet; "hello" read as bytes; the bytes packet read as a string: refused, and gone; "0"; the queue empty)
  assert.equal(rep.terminals['late.repl'], "None\nb'\\x01\\x00\\x01hello'\nreceived packet is not a string\n0 None\n");
});
