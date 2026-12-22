// A file of a project replaced through the MCP as an assistant replaces it (#9426): read first (read_file, a long one in
// all its parts), then written whole. For the tests that write over a file they did not make with write_file themselves;
// a new file, or one the test wrote with it, needs write_file alone.
//   rewrite(call, { project, path, text })   call(tool, args): the test's own; returns write_file's answer

export async function rewrite(call, args) {
  const { TOOLS } = await import('../server/mcp.js');   // (here, not above: a test sets its workspace before it loads the server)
  const read = TOOLS.find(t => t.name === 'read_file');
  let start = 0;
  do { start = (await read.run({ project: args.project, path: args.path, start })).data.next; } while (start !== undefined);
  return call('write_file', args);
}
