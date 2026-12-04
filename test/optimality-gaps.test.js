// The research review (#6091) assembled from its sources by scripts/optimality-gaps.mjs: the repository's
// optimality-gaps.{md,bib,tex} are what the sources give, every citation has its entry; on a small review of two
// fronts, the numbering, the § references, the merged bibliography and the LaTeX.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assemble, DIR, FRONTS } from '../scripts/optimality-gaps.mjs';

test('the repository\'s review: its three files are what the sources give, every citation in the bibliography', () => {
  const r = assemble();
  for (const k of ['md', 'bib', 'tex']) {
    assert.equal(fs.readFileSync(path.join(DIR, `optimality-gaps.${k}`), 'utf8'), r[k], `optimality-gaps.${k}: run node scripts/optimality-gaps.mjs`);
  }
  assert.deepEqual(r.report.missing, []);
  // the sections numbered 1 to 11, the fronts §2-§8 in order
  const top = [...r.md.matchAll(/^## (\d+)\. /gm)].map(m => +m[1]);
  assert.deepEqual(top, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  // the LaTeX's environments closed, its braces balanced
  for (const env of ['itemize', 'enumerate', 'longtable', 'quote']) {
    assert.equal(r.tex.split(`\\begin{${env}}`).length, r.tex.split(`\\end{${env}}`).length, env);
  }
  const bare = r.tex.replace(/\\[{}]/g, '');
  assert.equal(bare.split('{').length, bare.split('}').length);
  assert.ok(!/\[@|\*\*|`/.test(r.tex), 'no Markdown left in the LaTeX');
});

/** A review of `fronts` (name -> [section, method, bib]) in a temporary folder. */
function review(fronts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gaps-'));
  fs.mkdirSync(path.join(dir, 'sections')); fs.mkdirSync(path.join(dir, 'bib'));
  const w = (p, t) => fs.writeFileSync(path.join(dir, p), t);
  w('sections/front.md', '---\ntitle: "T"\nauthor: "A"\ndate: "D"\n---\n\n# Abstract\n\nShort & 50%.\n\n# Introduction\n\nIntro.\n\n## Method\n\nHow.\n');
  w('sections/back.md', '# Synthesis\n\n## Known\n\nSee §3.\n\n# Appendix A. Method per front\n\nLogs.\n');
  for (const f of FRONTS) {
    const [sec, meth, bib] = fronts[f] ?? [`# ${f}\n\n## 1. Only\n\nNothing.\n`, `# ${f} method\n\n## Queries\n\nq\n`, ''];
    w(`sections/${f}.md`, sec); w(`sections/${f}-method.md`, meth); w(`bib/${f}.bib`, bib);
  }
  return dir;
}

test('a front: its headings under its §, its own § references renumbered, the citations\' locators kept', () => {
  const r = assemble(review({
    hls: ['# HLS\n\n## 1. Problem\n\n### 1.1 Detail\n\nAs §1.1 shows [@a2000x, §2], see `hls-method.md`.\n\n## References\n\nSee `hls.bib`.\n',
      '# m\n\n## Queries\n\nq\n', '@article{a2000x, author={A. One, B. Two and C. Three}, title={X}, year={2000}}\n'],
  }));
  assert.match(r.md, /^## 2\. HLS$/m);
  assert.match(r.md, /^### 2\.1 Problem$/m);
  assert.match(r.md, /^#### 2\.1\.1 Detail$/m);
  assert.match(r.md, /As §2\.1\.1 shows \[@a2000x, §2\], see Appendix A\./);
  assert.ok(!r.md.includes('See the bibliography'), 'the front\'s References section dropped');
  assert.match(r.md, /^### 1\.1 Method$/m);
  assert.match(r.md, /^## 9\. Synthesis$/m);
  assert.match(r.md, /^### 9\.1 Known$/m);
  assert.match(r.md, /^### A\.1 HLS \(§2\)$/m);
  // "A. One, B. Two and C. Three" → names joined by "and"
  assert.match(r.bib, /author=\{A\. One and B\. Two and C\. Three\}/);
  assert.deepEqual(r.report, { ...r.report, missing: [], uncited: [] });
  // LaTeX: the citation with its locator, the special characters escaped
  assert.match(r.tex, /\\autocite\[\\S\{\}2\]\{a2000x\}/);
  assert.match(r.tex, /Short \\& 50\\%\./);
  assert.match(r.tex, /\\subsection\{Problem\}/);
  assert.match(r.tex, /\\printbibliography\n\\appendix/);
});

test('the bibliographies merged: a key kept once, a different title under the same key reported, a missing key found', () => {
  const r = assemble(review({
    hls: ['# HLS\n\n## 1. A\n\nUses [@k2001y; @gone2002z, p. 3].\n', '# m\n', '@article{k2001y, title={Same paper}, year={2001}}\n'],
    ml: ['# ML\n\n## 1. B\n\nUses [@k2001y].\n', '# m\n', '@article{k2001y, title={Another paper}, year={2001}, doi={10.1/x}}\n'],
  }));
  assert.equal(r.bib.match(/\{k2001y,/g).length, 1);
  assert.match(r.bib, /doi=\{10\.1\/x\}/, 'the entry with a DOI wins');
  assert.deepEqual(r.report.conflicts, [['k2001y', 'hls', 'ml']]);
  assert.deepEqual(r.report.missing, ['gone2002z']);
  assert.match(r.tex, /\\autocites\{k2001y\}\[p\. 3\]\{gone2002z\}/);
});

test('LaTeX: a table, nested lists, a quote, links and emphasis', () => {
  const sec = '# HLS\n\n## 1. A\n\n> Note: *[abstract]* marks.\n\n| W | Y |\n|---|---|\n| **a** | 1_2 |\n\n' +
    '- one\n  - two [x](https://e.org/a%20b)\n- three https://e.org/c#d\n\n1. first\n2. second\n\nText.\n';
  const r = assemble(review({ hls: [sec, '# m\n', ''] }));
  assert.match(r.tex, /\\begin\{quote\}\\small\nNote: \\emph\{\[abstract\]\} marks\./);
  assert.match(r.tex, /\\textbf\{W\} & \\textbf\{Y\} \\\\ \\hline/);
  assert.match(r.tex, /\\textbf\{a\} & 1\\_2 \\\\ \\hline/);
  assert.match(r.tex, /\\begin\{itemize\}\n\\item one\n\\begin\{itemize\}\n\\item two \\href\{https:\/\/e\.org\/a\\%20b\}\{x\}\n\\end\{itemize\}\n\\item three \\url\{https:\/\/e\.org\/c\\#d\}\n\\end\{itemize\}/);
  assert.match(r.tex, /\\begin\{enumerate\}\n\\item first\n\\item second\n\\end\{enumerate\}/);
});

// #6831, #6832 (CodeQL js/incomplete-sanitization): a URL's backslash went into \href and \url as it was, the start
// of a TeX command (\input…); percent-encoded now, as a browser sends it (its % then escaped as any)
test('LaTeX: a link\'s backslash percent-encoded', () => {
  const sec = '# HLS\n\n## 1. A\n\nSee [x](https://e.org/a\\input%z) and https://e.org/b\\c#d here.\n';
  const r = assemble(review({ hls: [sec, '# m\n', ''] }));
  assert.match(r.tex, /See \\href\{https:\/\/e\.org\/a\\%5Cinput\\%z\}\{x\} and \\url\{https:\/\/e\.org\/b\\%5Cc\\#d\} here\./);
  assert.doesNotMatch(r.tex, /e\.org\/[ab]\\(input|c)/);
});

// #7140-#7142 (CodeQL js/double-escaping, js/incomplete-sanitization): a URL escaped in one pass, each character once
// (a backslash's %5C escaped as a %, a % of the URL escaped once, never \\%); a brace percent-encoded, where an
// unbalanced one closed \href's or \url's argument and the rest of the URL became TeX
test('LaTeX: a link\'s URL escaped in one pass, its braces percent-encoded', () => {
  const sec = '# HLS\n\n## 1. A\n\nSee [x](https://e.org/a}\\input{%25) and https://e.org/b{c}\\%#d here.\n';
  const r = assemble(review({ hls: [sec, '# m\n', ''] }));
  assert.match(r.tex, /See \\href\{https:\/\/e\.org\/a\\%7D\\%5Cinput\\%7B\\%25\}\{x\} and \\url\{https:\/\/e\.org\/b\\%7Bc\\%7D\\%5C\\%\\#d\} here\./);
  assert.doesNotMatch(r.tex, /\\\\%|\\input|e\.org\/[ab][^\\]*[{}]/);
});
