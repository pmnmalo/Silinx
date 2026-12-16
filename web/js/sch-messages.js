// The Schematic editor's messages in the console (#8599, docs/UI-GUIDELINES.md: every message the console's, never over
// the canvas): its refusals (a short of two named nets, an invalid or reserved name, a marker's name taken) ERROR lines,
// its Errors tab in front; an edit that changed the connections a WARNING line, its Warnings tab in front; its notes
// (Rearrange's, Try it's) lines of their own. Each line names its drawing; its text stays English (what the followers
// and the MCP get), drawn in the interface's language.
import { log, showConsolePage } from './console.js';
import { t } from './i18n.js';

const LEVELS = { error: ['ERROR', 'err', 'errors'], warn: ['WARNING', 'warn', 'warnings'], info: [null, 'info', null] };

/** The `onMessage(text, level)` of mountSchEditor for the drawing `name` (its file's name): a text starting
 *  `WARNING: ` or `ERROR: ` (the tools' messages, #4000) at that level whatever the level given. */
export function schMessage(name) {
  return (text, level = 'info') => {
    const tagged = /^(WARNING|ERROR): (.*)$/s.exec(String(text));
    const [tag, cls, page] = LEVELS[tagged ? (tagged[1] === 'ERROR' ? 'error' : 'warn') : level] || LEVELS.info;
    const body = tagged ? tagged[2] : String(text);
    const line = (m) => `${tag ? `${tag}: ` : ''}${name}: ${m}`;
    log(line(body), cls, { src: 'app', draw: () => line(t(body)) });
    if (page) showConsolePage(page);
  };
}
