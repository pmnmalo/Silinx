// A phone's editors (#5121): on a phone (PHONE_QUERY of web/js/narrow.js, under 600 px) a document is read, simulated
// and tried out, not edited: an editor opened there opens read only, as a followed project's (#3181), with the
// read-only notice at the right end of its toolbar (docs/UI-GUIDELINES.md), its tip saying where to edit it. Opened
// again on a wider screen (a tablet, a computer, the phone turned so), it edits. A project of a newer Silinx version's
// editors are read-only the same way, on any screen, its notice first (#7190, web/js/newer-project.js).

import { h } from './ui.js';
import { isPhone } from './narrow.js';
import { newerProjectNotice, newerProjectOpen } from './newer-project.js';

/** The phone's read-only notice for an editor's toolbar (a newer Silinx's project's first); null on a wider screen. */
export const phoneNotice = () => newerProjectNotice() ?? (isPhone()
  ? h('span', { class: 'gen-banner read-only', 'data-phone-notice': '', title: 'Edit it on a tablet or a computer' }, 'Read-only on a phone')
  : null);

/** A drawing editor's options on a phone (read only, its Try it kept, the notice); null on a wider screen. */
export const phoneOnly = () => (newerProjectOpen() || isPhone() ? { readOnly: true, simulate: true, banner: phoneNotice() } : null);
