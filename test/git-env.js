// The environment of the git a test runs itself: no configuration of the computer's nor of the user's, an empty file of the
// test's own in its place (os.devNull is \\.\nul on Windows, which git does not open: "unable to access", #9913).
import fs from 'node:fs';
import path from 'node:path';

/** The environment for git, its empty global configuration kept in the test's scratch folder `tmp`. */
export function gitEnv(tmp) {
  const file = path.join(tmp, 'gitconfig-empty');
  fs.writeFileSync(file, '');
  return { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: file };
}
