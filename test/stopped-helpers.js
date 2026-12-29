// What the tests of a stopped server share (test/fixtures/stopped/stop.mjs, the child's side), on every system.
import fs from 'node:fs';
import path from 'node:path';

/** What a child that stopBefore may have ended says: 'stopped', its output, or 'failed …' (execFile's error, stdout, stderr). */
export function endOf(error, out, err) {
  if (!error) return out.trim();
  // (a process that ends itself: a signal, but on Windows an exit code of 1; the word written just before says it is that)
  return out.endsWith('stopping') && (error.signal === 'SIGKILL' || process.platform === 'win32') ? 'stopped' : `failed ${err || error.message}`;
}

/** The trust records of the configuration folder `cfg` name the folders of the workspace `from`: those of `to` instead. */
export function trustMoved(cfg, from, to) {
  const f = path.join(cfg, 'trusted-projects.json');
  if (!fs.existsSync(f)) return;
  const [a, b] = [from, to].map(d => fs.realpathSync.native(d)), j = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const r of j.projects) if (r.dir.startsWith(a + path.sep)) r.dir = b + r.dir.slice(a.length);
  fs.writeFileSync(f, JSON.stringify(j));
}
