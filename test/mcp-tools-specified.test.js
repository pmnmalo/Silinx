// Every tool of the MCP server is named in a document of the specification (#11350), beside the rule it follows: a tool
// that none of them names has its behaviour written nowhere but in its own description. A name is looked for as code
// (`git`, `simulate`): many tools' names are common words too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TOOLS } from '../server/mcp.js';

// the specification's documents (CLAUDE.md, #7841)
const DOCS = ['docs/PROJECT.md', 'docs/SPECIFICATION.md', 'docs/CIRCUITS.md', 'docs/DRAWINGS.md', 'docs/UI-GUIDELINES.md', 'docs/user/en/circuits-reference.md'];

/** The names that `text` does not name as code: `name` alone, or first in its code (`simulate top`). */
const notNamed = (names, text) => names.filter((n) => !new RegExp(`\`${n}[\`\\s]`).test(text));

test('#11350 every tool of the MCP server is named, as code, in a document of the specification', () => {
  const names = TOOLS.map((t) => t.name);
  assert.ok(names.length > 100, `${names.length} tools`);
  const text = DOCS.map((f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n');
  assert.deepEqual(notNamed(names, text), [], `tools named in none of ${DOCS.join(', ')}: write each beside the rule it follows`);
});

test('#11350 a tool\'s name is found as code only, whole', () => {
  assert.deepEqual(notNamed(['git', 'link', 'verify', 'simulate'], 'a git link; `git_x`, `.git`, `my link`; `verify`; `simulate\ntop`'), ['git', 'link']);
});
