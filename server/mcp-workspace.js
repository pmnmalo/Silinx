// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's workspace_folder (#8876): the workspace folder said, or changed as the Start page's Change Folder…
// changes it, through the same function (server/workspace-folder.js setWorkspaceFolder), its checks and messages: an
// existing folder of the user's, its real path kept in config.json, never a system folder (a hidden
// folder, an application's data and a Windows network folder are chosen in the interface only, #9058); SILINX_WORKSPACE, when set, wins and is not changed. A page of
// the server sees the change at its next listing. A folder in the home is said from it (~/…): no result names the user's home (#3418; the workspace's own path is <workspace>, as every tool says it).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { toolError } from './mcp-util.js';
import { setWorkspaceFolder, workspaceInfo } from './workspace-folder.js';

// (the path after ~ with '/', as on every system: ~/Silinx-projects, never Windows's backslashes, as <workspace>'s, #9148)
const home = () => { try { return fs.realpathSync.native(os.homedir()); } catch { return os.homedir(); } };
const tilde = f => { const h = home(); return f.startsWith(h + path.sep) ? `~${f.slice(h.length).replace(/\\/g, '/')}` : f; };
const said = w => ({ ...w, folder: tilde(w.folder), ...(w.was ? { was: tilde(w.was) } : {}) });
const FROM = { environment: 'SILINX_WORKSPACE', chosen: 'chosen in Open Project or by workspace_folder', default: 'the default' };

export const WORKSPACE_TOOLS = [
  {
    name: 'workspace_folder', title: 'Workspace Folder',
    description: 'The workspace folder, where the projects are kept (the Start page\'s Where Projects Are Kept), and where it comes from; with folder, changed as Change Folder… does: an existing folder of the user\'s (its real path kept, across restarts), never a system or hidden folder, an application\'s, the home folder itself or a project\'s folder. Refused when SILINX_WORKSPACE sets it.',
    inputSchema: { type: 'object', properties: {
      folder: { type: 'string', description: 'The new workspace folder: an absolute path (or ~/…) on this computer.' },
    }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async run({ folder }) {
      if (folder === undefined) {
        const w = said(workspaceInfo());
        return { text: `The workspace folder is ${w.folder} (${FROM[w.source]}).`, data: w };
      }
      let r;
      try { r = said(await setWorkspaceFolder(folder, { assistant: true })); } catch (e) { throw toolError(e.message); }
      return { text: r.folder === r.was ? `The workspace folder is ${r.folder}: unchanged.` : `The workspace folder is now ${r.folder} (was ${r.was}).`, data: r };
    },
  },
];
