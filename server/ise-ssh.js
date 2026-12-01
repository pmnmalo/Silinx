// The ssh of a long batch on the ISE host (#6689): compare-ise.mjs's trce of Silinx's routings and check-open-flow.mjs,
// on the settings of the ISE runner's own ssh (sshParts: the port, the identity file, the user's sshArgs), with
// keepalives and a connection timeout; and rsync's -e of it. Each script wrote its own options before, without the
// identity: a key the ssh agent does not offer was refused (Permission denied (publickey…)) where ISE's builds got in.
import { sshParts, shQuote } from './ise.js';

// (after the user's own sshArgs: ssh takes an option's first value, so theirs win)
const BATCH = ['-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=4', '-o', 'ConnectTimeout=30'];

/** A batch's ssh on ssh settings ({ host, user, port, identity, sshArgs }, the config's ssh): { target, opts, rsyncShell }
 *  (ssh [...opts, '--', target, command]; rsync -e rsyncShell). */
export function batchSsh(ssh) {
  const { target, opts } = sshParts({ ssh: ssh || {} });
  const all = [...opts, ...BATCH];
  return { target, opts: all, rsyncShell: ['ssh', ...all].map(shQuote).join(' ') };
}

/** The ssh settings of a host given as [user@]host (SILINX_ISE_HOST): the config's port, identity and sshArgs when it
 *  names the config's host, else none of them (another machine's). */
export function sshSettingsFor(hostArg, cfgSsh = {}) {
  const name = String(hostArg).replace(/^[^@]*@/, '');
  const same = !!cfgSsh?.host && name === cfgSsh.host;
  return same ? { port: cfgSsh.port, identity: cfgSsh.identity, sshArgs: cfgSsh.sshArgs, host: hostArg, user: '' } : { host: hostArg, user: '' };
}
