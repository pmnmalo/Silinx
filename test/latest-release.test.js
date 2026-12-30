// The repository's latest release is Silinx's (#11882): the README's and the guide's download links go to releases/latest, and the
// ESP32's MicroPython, published as a release of this repository, took its place. Every workflow that makes a release says whether it
// is the latest, Silinx's alone; the site's stable edition is built from Silinx's newest release whatever GitHub's latest one is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { workflowFiles } from './workflows-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, '.github/workflows');

/** The commands of a text that hold `words`, their continued lines (\) joined, comments left out. */
const commands = (text, words) => text.split('\n').filter(l => !/^\s*#/.test(l)).join('\n').replace(/\\\n\s*/g, ' ').split('\n').filter(l => l.includes(words)).map(l => l.trim());
/** What is wrong with a workflow's releases, [] when nothing. */
function releaseProblems(file, text) {
  const out = [];
  for (const c of commands(text, 'gh release create')) {
    const own = file === 'release.yml', latest = /\s--latest(?:=true)?(?=\s|$)/.test(c), not = /\s--latest=false(?=\s|$)/.test(c), pre = /\s--prerelease(?=\s|$)/.test(c);
    if (own ? !latest || not : latest || !(not || pre)) out.push(`${file}: ${own ? 'Silinx\'s release says --latest' : 'another release says --latest=false (or --prerelease)'}: ${c.slice(0, 80)}`);
  }
  // an action that makes releases has its own default: none is used; gh release view with no tag is GitHub's latest, whoever's
  if (/uses:\s*\S*(?:action-gh-release|create-release|release-action)@/.test(text)) out.push(`${file}: a release made by an action`);
  for (const c of commands(text, 'gh release view')) if (/gh release view\s*(?:-|$|\))/.test(c)) out.push(`${file}: gh release view with no tag`);
  if (commands(text, 'releases/latest').length) out.push(`${file}: releases/latest`);
  return out;
}

test('#11882 every workflow that makes a release says whether it is the latest: Silinx\'s alone', () => {
  const makes = [];
  for (const f of workflowFiles(DIR)) {
    const text = fs.readFileSync(path.join(DIR, f), 'utf8');
    if (commands(text, 'gh release create').length) makes.push(f);
    assert.deepEqual(releaseProblems(f, text), []);
  }
  // (a new one is read by the rule above; the list says the reading finds them)
  for (const f of ['dev-release.yml', 'micropython-wasm.yml', 'release.yml']) assert.ok(makes.includes(f), f);
});

test('#11882 regression: the workflows as they were, and the other shapes, are refused', () => {
  const n = (f, t) => releaseProblems(f, t).length;
  assert.equal(n('micropython-wasm.yml', '          gh release create "$TAG" --repo "$R" \\\n            --notes "x" \\\n            out/a\n'), 1);
  assert.equal(n('release.yml', '          gh release create "$GITHUB_REF_NAME" out/* --title "Silinx $V"\n'), 1);
  assert.equal(n('pages.yml', '          TAG=$(gh release view --repo "$GITHUB_REPOSITORY" --json tagName --jq .tagName)\n'), 1);
  assert.equal(n('a.yml', '          gh release create "$TAG" --latest\n'), 1);
  assert.equal(n('release.yml', '          gh release create "$TAG" --latest=false\n'), 1);
  assert.equal(n('a.yml', '          # gh release create x --latest=false\n          gh release create "$TAG" out/*\n'), 1);
  assert.equal(n('a.yml', '      - uses: softprops/action-gh-release@v2\n'), 1);
  assert.equal(n('a.yml', '          curl -L https://api.github.com/repos/o/r/releases/latest\n'), 1);
  // right: said on a continued line, a prerelease, a release looked at by its tag
  assert.equal(n('a.yml', '          gh release create "$TAG" \\\n            --latest=false \\\n            out/a\n'), 0);
  assert.equal(n('dev-release.yml', '          gh release view dev --json tagName\n          gh release create dev out/* --prerelease\n'), 0);
  assert.equal(n('release.yml', '          gh release create "$TAG" out/* --latest --title x\n'), 0);
});

test('#11882 the site\'s stable edition: the tag of Silinx\'s newest release, not of GitHub\'s latest one', () => {
  const run = input => { const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/silinx-release-tag.mjs')], { input, encoding: 'utf8' }); return [r.status, r.stdout, r.stderr]; };
  const pages = (...p) => JSON.stringify(p.map(tags => tags.map(t => (typeof t === 'string' ? { tag_name: t } : t))));
  // as on 2026-12-30: the MicroPython's published after v16.1.0; 16.1.0 is above 16.0.10 and 9.9.9, on another page too
  assert.deepEqual(run(pages(['micropython-wasm-v1.29.0-2', 'micropython-pico-v1.29.0', 'dev', 'v16.0.10', 'v9.9.9'], ['v16.1.0', 'silinx-fpga-v20.0.0'])), [0, 'v16.1.0\n', '']);
  assert.deepEqual(run(pages([{ tag_name: 'v17.0.0', draft: true }, { tag_name: 'v16.2.0', prerelease: true }, 'v16.1.0', 'v16.3.0-rc1'])), [0, 'v16.1.0\n', '']);
  // none, or GitHub's answer not a list: the step fails, and the site keeps what it had
  assert.deepEqual(run(pages(['micropython-wasm-v1.29.0-2'])), [1, '', '::error::no published release of Silinx (vX.Y.Z)\n']);
  for (const bad of ['', '{"message":"Not Found"}']) assert.deepEqual(run(bad), [1, '', '::error::not a list of releases\n']);
  const yml = fs.readFileSync(path.join(DIR, 'pages.yml'), 'utf8');
  assert.match(yml, /TAG=\$\(gh api --paginate --slurp "repos\/\$GITHUB_REPOSITORY\/releases\?per_page=100" \| node scripts\/silinx-release-tag\.mjs\)\n {10}echo "tag=\$TAG" >> "\$GITHUB_OUTPUT"/);
});
