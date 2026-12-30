#!/usr/bin/env node
// The tag of Silinx's newest release (v16.1.0), which .github/workflows/pages.yml builds the site's stable edition from (#11882): not
// GitHub's "latest" release, which may be a package's (micropython-wasm-v…). By the rule of Check for Updates (core/silinx-release.js):
// the highest vX.Y.Z of the published releases, no draft nor prerelease. Reads GitHub's list of releases on its standard input:
//   gh api --paginate --slurp "repos/<owner>/<name>/releases?per_page=100" | node scripts/silinx-release-tag.mjs
import fs from 'node:fs';
import { silinxRelease } from '../core/silinx-release.js';

let list = null;
try { list = JSON.parse(fs.readFileSync(0, 'utf8')); } catch { /* said below */ }
// (--slurp: the pages' lists in a list)
const release = Array.isArray(list) ? silinxRelease(list.flat()) : null;
if (!release) {
  console.error(`::error::${Array.isArray(list) ? 'no published release of Silinx (vX.Y.Z)' : 'not a list of releases'}`);
  process.exit(1);
}
console.log(release.tag_name);
