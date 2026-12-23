// Test helper (#5499): a bench's lines as the MCP's check_drawing, simulate and try_it say them, but those of what its
// devices do not simulate ("uno: not simulated: …"), which test/mcp-fidelity.test.js asserts.
export const benchLines = (text) => text.split('\n').filter((l) => !/^[\w, ]+: not simulated: /.test(l));
