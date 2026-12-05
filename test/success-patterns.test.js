// A run with warnings ends "completed successfully with N warning(s)" (server/mcp-check.js, core/system-check.js,
// web/js/processes.js…): a test's pattern that stops at "completed successfully" takes it for a clean run, and a new
// warning passes unseen (#6288). So every pattern of the tests that names a run's success says where it ends: the line's
// end (`$`, `\.`), what follows (` \(…`), its warnings (` with 2 warning`), or none (`(?! with)`). An alternation with
// "failed" only waits for the run's end, either way, which the test then asserts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/** The places of `text` (a test file) where a pattern stops at "completed successfully": a regular
 *  expression's end (`…successfully/`, a RegExp's template `…successfully\``), an alternation other than "failed".
 *  (A string is compared whole: an array's includes(), ===, endsWith().) Comments are not read. Each: its line number and the line. */
function openSuccessPatterns(text) {
  const out = [];
  text.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(/completed successfully/g)) {
      const before = line.slice(0, m.index), after = line.slice(m.index + m[0].length);
      if (/(^|\s)\/\/|^\s*\*|\/\*/.test(before)) continue;   // (a comment)
      const open = after.startsWith('/')
        || (after.startsWith('`') && /RegExp\(/.test(before))
        || (after.startsWith('|') && !/^\|[^/]*failed/.test(after));
      if (open) out.push({ line: i + 1, text: line.trim() });
    }
  });
  return out;
}

test('#6288 openSuccessPatterns: a pattern that stops at "completed successfully"; one that says where it ends is not', () => {
  const open = [
    'assert.match(log, /Process "Check Syntax" completed successfully/);',
    'await page.waitConsole(new RegExp(`${x}[\\\\s\\\\S]*Process "C Simulation" completed successfully`));',
    'assert.match(log, /completed successfully|done/);',
  ];
  for (const l of open) assert.equal(openSuccessPatterns(l).length, 1, l);
  const closed = [
    'assert.match(log, /^Process "Check Syntax" completed successfully$/m);',
    'assert.match(log, /completed successfully\\.$/);',
    'assert.match(log, /completed successfully(?! with)/);',
    'assert.match(log, /completed successfully with 2 warning\\(s\\)/);',
    'assert.match(r.text, /completed successfully \\(8 sites\\)\\./);',
    'await page.waitConsole(/Process "Implement Design" (completed successfully|failed)/);',
    'await page.waitConsole(/completed successfully|failed/);',
    'assert.deepEqual(lines, [\'Process "X" completed successfully\']);',
    'assert.ok(s.text.endsWith(\'Process "C Simulation" completed successfully\'));',
    'assert.ok(lines.includes(\'Process "X" completed successfully\'));',
    'assert.ok(lines.filter((l) => l === \'Process "X" completed successfully\').length);',
    '  // (its HDL checked with no warnings: /completed successfully/)',
  ];
  for (const l of closed) assert.deepEqual(openSuccessPatterns(l), [], l);
});

test('#6288 every test pattern of a run\'s success says where it ends: a run with warnings is no clean run', () => {
  const files = execFileSync('git', ['ls-files', 'test'], { encoding: 'utf8' }).split('\n')
    .filter((f) => /\.m?js$/.test(f) && !f.startsWith('test/fixtures/') && f !== 'test/success-patterns.test.js' && fs.existsSync(f));
  const found = files.flatMap((f) => openSuccessPatterns(fs.readFileSync(f, 'utf8')).map((o) => `${f}:${o.line}: ${o.text}`));
  assert.deepEqual(found, [], `say where they end (\`completed successfully$\`/m, \`\\.\`, \`(?! with)\`) or assert their warnings:\n${found.join('\n')}`);
});
