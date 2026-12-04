// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project of a newer Silinx version (#7190, core/doc-format.js newerProject): opened read-only, its editors with the
// read-only notice at the right end of their toolbar (web/js/phone-readonly.js's options, docs/UI-GUIDELINES.md), why in
// the console's warnings; its writes refused by the stores (server/projects.js, web/js/project-store.js).
import { h } from './ui.js';

let newer = null;   // (the open project's message, or null)
/** The project opened (web/js/project.js): its newer version's message, or null (one this Silinx writes, or none). */
export const setNewerProject = (message) => { newer = message || null; };
/** Whether the open project is a newer Silinx version's (read-only). */
export const newerProjectOpen = () => newer !== null;
/** Its read-only notice for an editor's toolbar; null for a project this Silinx writes. */
export const newerProjectNotice = () => (newer
  ? h('span', { class: 'gen-banner read-only', 'data-newer-project-notice': '', title: 'Update Silinx to change it' }, 'Read-only, a project of a newer Silinx')
  : null);
