// Silinx - the process between the server and a QEMU it starts (#5501), so that QEMU ends with the server however the
// server ends (a crash and SIGKILL too, which run no code of it): `node qemu-guard.js <program> <arguments…>` starts the
// program on its own standard streams and waits on its fourth one (fd 3), a pipe the server holds and never writes to.
// The pipe over, the server's or its choice, the program is killed. QEMU's own option for it (-run-with exit-with-parent)
// is of QEMU 10.2 on, and Espressif's is older.
import net from 'node:net';
import { spawn } from 'node:child_process';

const [program, ...args] = process.argv.slice(2);
const child = spawn(program, args, { stdio: ['inherit', 'inherit', 'inherit'] });
const kill = () => { child.kill('SIGKILL'); };
const held = new net.Socket({ fd: 3, readable: true, writable: false });
held.on('error', kill);
held.on('close', kill);
held.resume();
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, kill);
child.on('error', e => { process.stderr.write(`${e.message}\n`); process.exit(127); });
// (its end said as a shell says it: its exit code, or 128 and up for a signal)
child.on('exit', (code, signal) => process.exit(code ?? (signal === 'SIGKILL' ? 137 : 128)));
