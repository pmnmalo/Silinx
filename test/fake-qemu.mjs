// A small program that stands for QEMU in the tests (#5501): it speaks QMP on its standard streams, joins the socket its
// `-chardev socket,id=uart` names and, once told to continue, says "boot" there and answers each byte's upper case.
// `node fake-qemu.mjs <mode> <version text> <log> …QEMU's arguments`: the arguments and its process id written to the log.
// mode: 'ok'; 'exit' (an error said, then its end at once); 'hang' (nothing ever said); 'mute' (no serial port joined);
// 'garbage' (no QMP); 'deaf' (quit never answered); 'crash' (its end two bytes after its start); 'off' (the machine
// shuts itself down at the first byte); 'flood' (its serial port sent to without end, as fast as it is taken, the bytes
// written so far in the file <log>.sent), 'early' (a flood too, its answer that it runs 0.3 s after it began); 'unread' (its serial port never read).
import fs from 'node:fs';
import net from 'node:net';

const [mode, version, log, ...args] = process.argv.slice(2);
if (args[0] === '--version') { console.log(`QEMU emulator version ${version}`); process.exit(0); }
fs.writeFileSync(log, JSON.stringify({ pid: process.pid, args, env: Object.keys(process.env) }));
const say = m => process.stdout.write(`${JSON.stringify(m)}\r\n`);
setInterval(() => {}, 1000);   // (its life its own: never ended by its streams' end)

if (mode === 'exit') { process.stderr.write('qemu: could not load the image\n'); process.exit(1); }
if (mode === 'garbage') process.stdout.write('hello\n');
if (mode !== 'hang' && mode !== 'exit' && mode !== 'garbage') {
  const path = /path=((?:[^,]|,,)*)/.exec(args.find(a => a.startsWith('socket,id=uart')))[1].replaceAll(',,', ',');
  const uart = mode === 'mute' ? null : net.connect(path);
  uart?.on('error', () => {});
  let sent = 0;
  const flood = () => {
    while (uart.write('x'.repeat(4096))) sent += 4096;
    sent += 4096;
    fs.writeFileSync(`${log}.sent`, String(sent));
    uart.once('drain', () => setImmediate(flood));
  };
  let state = 'prelaunch', ready = false, text = '', got = 0;
  if (mode !== 'unread') uart?.on('data', d => {
    got += d.length;
    if (mode === 'crash' && got >= 2) { process.stderr.write('qemu: internal error\n'); process.exit(3); }
    if (mode === 'off') { say({ event: 'SHUTDOWN', data: { guest: true, reason: 'guest-shutdown' }, timestamp: { seconds: 0, microseconds: 0 } }); setTimeout(() => process.exit(0), 20); return; }
    uart.write(String(d).toUpperCase());
  });
  const answers = {
    qmp_capabilities() { ready = true; return {}; },
    cont() { if (state === 'prelaunch') { uart?.write('boot\n'); if (mode === 'flood' || mode === 'early') flood(); } state = 'running'; return {}; },
    stop() { state = 'paused'; return {}; },
    'query-status': () => ({ running: state === 'running', status: state }),
    quit() { setTimeout(() => process.exit(0), 5); return {}; },
  };
  say({ QMP: { version: { qemu: { major: 11, minor: 2, micro: 0 }, package: '' }, capabilities: ['oob'] } });
  process.stdin.on('data', d => {
    text += d;
    for (let i; (i = text.indexOf('\n')) >= 0;) {
      const { execute, id } = JSON.parse(text.slice(0, i));
      text = text.slice(i + 1);
      if (mode === 'deaf' && execute === 'quit') continue;
      if (!answers[execute] || (!ready && execute !== 'qmp_capabilities')) say({ error: { class: 'CommandNotFound', desc: `The command ${execute} has not been found` }, id });
      else { const m = { return: answers[execute](), id }; if (mode === 'early' && execute === 'cont') setTimeout(say, 300, m); else say(m); }
    }
  });
}
