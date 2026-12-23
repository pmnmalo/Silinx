// A project handed in as a pull request on a server (#9241, core/github-pulls.js): its status from the back end in use (the
// system's git, or GitHub's API with SILINX_GIT=github), its pull request through GitHub's API with the environment's
// token (GH_TOKEN); with none, GitHub's own page to make it. The interface's routes (git-routes.js) and the MCP's git
// pull_request (mcp-git.js) call these functions.
import * as Git from './git.js';
import * as GH from './git-github.js';
import { pullState, submitPull } from '../core/github-pulls.js';

const status = name => (GH.githubBackend() ? GH : Git).gitStatus(name);

/** The project's pull request: core/github-pulls.js pullState. */
export const gitPullState = async name => pullState(GH.apiClient(), await status(name));
/** The project submitted as a pull request: submitPull's; allow(base): the caller's word before it is made. */
export const gitSubmitPull = async (name, { title, body = '', allow = null }) => submitPull(GH.apiClient(), await status(name), { title, body, allow });
