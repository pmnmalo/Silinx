// SECURITY.md's statements that the code's facts check (#8724): where the server's token travels, and what an assistant's
// import_source into a trusted project is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const flat = t => t.replace(/\s+/g, ' ');

test('#8724 SECURITY.md: the token in the X-Silinx-Token header and in the owner\'s relay upgrade (its subprotocol token.<token>), never in an address', () => {
  // (the relay reads it from the upgrade's subprotocols, the page sends it there)
  assert.match(read('server/collab-relay.js'), /sec-websocket-protocol'\][^\n]*startsWith\('token\.'\)/);
  const s = flat(read('SECURITY.md'));
  assert.ok(s.includes('The token travels in a request\'s `X-Silinx-Token` header, and in the owner\'s upgrade to the relay as a WebSocket subprotocol (`Sec-WebSocket-Protocol: token.<token>`, `server/collab-relay.js`, #8724), never in a request\'s address'));
  assert.ok(!s.includes('`X-Silinx-Token` header only'), 'the old statement gone');
});

test('#8724 SECURITY.md: import_source into a trusted project is the user\'s own, as write_file is (the project stays trusted)', () => {
  assert.match(read('server/mcp-transfer.js'), /name: 'import_source'/);
  const s = flat(read('SECURITY.md'));
  assert.ok(s.includes('So is a file `import_source` copies from the exchange folder into a trusted project (the MCP\'s, and the interface\'s Import Source): the project stays trusted, and an imported constraints file reaches Vivado as a written one does (#8724).'));
});
