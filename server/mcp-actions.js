// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A family of the MCP server's tools listed as one tool with an `action` argument (#5520): git's, a state diagram's
// settings, Silinx HLS's, the links, the versions, Merge Contribution's. tools/list holds one schema for the family (the
// arguments its tools share given once), so it costs less of a client's context; a call runs the action's own tool
// (server/mcp.js resolveTool), with its own schema's checks, its version kept before it, its drawings checked, its
// refusals in a design project and its untrusted label, all by the action's tool's name as before. The tools' old names
// still answer, deprecated: the call is the family's with that action, the result saying so.
import { checkArgs } from './mcp-args.js';

/** One tool of a family: name, title, description (each action's in a few words), actions ({ action: tool }, each tool
 *  as it was defined), action (the action argument's description, optional) and properties (an argument the actions
 *  define differently, given once for all of them; every other is the actions' own). The tool's arguments: action, then
 *  every action's, in their order; required: action and what every action requires. */
export function actionTool({ name, title, description, actions, action, properties = {} }) {
  const tools = Object.values(actions);
  const props = { action: { type: 'string', enum: Object.keys(actions), ...(action ? { description: action } : {}) } };
  for (const t of tools) {
    for (const [k, v] of Object.entries(t.inputSchema.properties || {})) {
      if (Object.hasOwn(properties, k)) { props[k] ??= properties[k]; continue; }
      if (props[k] && JSON.stringify(props[k]) !== JSON.stringify(v)) throw new Error(`${name}: its actions define ${k} differently: give it in properties`);
      props[k] = v;
    }
  }
  const required = ['action', ...(tools[0].inputSchema.required || []).filter(k => tools.every(t => (t.inputSchema.required || []).includes(k)))];
  const hint = (k, all) => (all ? tools.every(t => t.annotations?.[k]) : tools.some(t => t.annotations?.[k]));
  const annotations = { readOnlyHint: hint('readOnlyHint', true) };
  if (!annotations.readOnlyHint) Object.assign(annotations, { destructiveHint: hint('destructiveHint'), idempotentHint: hint('idempotentHint', true) });
  if (hint('openWorldHint')) annotations.openWorldHint = true;
  const tool = {
    name, title, description, inputSchema: { type: 'object', properties: props, required, additionalProperties: false }, annotations,
    // (a call made without server/mcp.js: the action's tool)
    async run(args, ctx) {
      const r = resolveAction(tool, args);
      if (r.error) return { text: r.error, isError: true };
      return r.tool.run(r.args, ctx);
    },
  };
  // (the family's tools, by action, for server/mcp.js to run the action's: not listed)
  Object.defineProperty(tool, 'actions', { value: actions, enumerable: false });
  return tool;
}

/** A call of a family's tool resolved: { tool (the action's), args (without action) }, or { error } (no action, or one the
 *  family has not, said as a schema's error). */
export function resolveAction(family, args) {
  const action = args?.action;
  const tool = typeof action === 'string' && Object.hasOwn(family.actions, action) ? family.actions[action] : null;
  if (!tool) return { error: checkArgs({ name: family.name, inputSchema: { type: 'object', properties: { action: family.inputSchema.properties.action }, required: ['action'] } }, args || {}) || `${family.name}: action: one of ${Object.keys(family.actions).join(', ')}` };
  const rest = { ...args };
  delete rest.action;
  return { tool, args: rest };
}

/** The old names of the families' tools (#5520): { old name: { family, action } }. */
export function oldNames(tools) {
  const out = new Map();
  for (const f of tools) for (const [action, t] of Object.entries(f.actions || {})) out.set(t.name, { family: f, action });
  return out;
}
