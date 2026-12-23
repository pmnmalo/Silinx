// The toolchain configuration test/ise/examples.test.js builds the examples with (#1916): Docker on the ISE machine shares
// only some folders (#482), so over ssh the builds go to a folder of their own in the configured one (SILINX_ISE_REMOTE_DIR,
// else the user's ssh.remoteDir), as scripts/check-open-flow.mjs does; else ~/silinx-examples.
// Called before the test points SILINX_CONFIG_DIR at its own configuration.
import fs from 'node:fs';
import os from 'node:os';
import { iseWorkBase, configPath } from '../server/toolchain.js';

export const ISE_SETTINGS = '/opt/Xilinx/14.7/ISE_DS/settings64.sh';

/** host: null for the image on this machine (SILINX_ISE_HOST=local), else { user, host }; folder: the test's own folder there. */
export function iseExamplesConfig({ host, image, folder = 'silinx-examples', env = process.env }) {
  if (!host) return { mode: 'docker', docker: { image, platform: 'linux/amd64', settings: ISE_SETTINGS } };
  const base = iseWorkBase('', env);
  const remoteDir = base ? `${base}/${folder}` : folder;
  return { mode: 'ssh', ssh: { host: host.host, user: host.user || '', ...userSshKeys(host.host, env), remoteDir, image, settings: ISE_SETTINGS } };
}

/** The user's own ssh settings the test's configuration keeps (#6849), read before it replaces theirs: the identity file
 *  (its leading ~ expanded: ssh is run with no shell) and the sshArgs, and the port when the host is the configuration's;
 *  without them ssh offers every key of the agent and the host refuses ("Too many authentication failures"). */
export function userSshKeys(hostName, env = process.env) {
  let ssh;
  try { ssh = JSON.parse(fs.readFileSync(configPath(), 'utf8')).ssh; } catch { ssh = null; }
  if (!ssh || typeof ssh !== 'object') return {};
  const home = env.HOME || os.homedir();
  const keys = {};
  if (ssh.identity) keys.identity = String(ssh.identity).replace(/^~(?=$|\/)/, home);
  if (Array.isArray(ssh.sshArgs) && ssh.sshArgs.length) keys.sshArgs = ssh.sshArgs;
  if (ssh.port && ssh.host === hostName) keys.port = ssh.port;
  return keys;
}
