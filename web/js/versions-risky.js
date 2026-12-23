// The page's commands that replace or remove a project's files (#5740), by their menu's label: a version of the project
// is kept before each (web/js/versions.js versionBefore; the MCP's tools of the same names: server/mcp-versions.js).
//   riskyReason(label) -> core/versions.js's reason ('before-…'), or null
const RISKY = [[/^Remove( from Project)?$/, 'before-remove'], [/^Delete (File|Folder)/, 'before-delete'], [/^Convert/, 'before-convert'],
  [/^(Add Copy to Project|Add Source|Import Source|Import Test Bench)/, 'before-import'], [/^Merge Contribution/, 'before-merge'], [/^(Pull|Merge Branch|Switch Branch)/, 'before-git'],
  // (a device placed on the bench changing what the project is, #7536: Change Mode's reason, gone since #6906)
  [/^Place Devices?$/, 'before-mode'],   // (a device placed on its bench, its files moved, #7536; no type of project, #7925)
  // (a device changed for another, #7604: its bench, its constraints, its folder)
  [/^Change Device/, 'before-change'],
  // (a function of a Zynq's PS program moved into the PL or back, #9246: web/js/zynq-move-ui.js's command, once its documents are saved,
  // not its menu's item, …to the PL or …Back to the PS, which runs it)
  [/^Move Function$/, 'before-function'],
  // (a drawing's signal renamed in the HDL sources and constraints that name its port, #7644: web/js/signal-rename-ui.js)
  [/^Rename Signal in HDL/, 'before-rename']];

export const riskyReason = label => RISKY.find(([re]) => re.test(String(label || '')))?.[1] ?? null;
