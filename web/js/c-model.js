// HDL to C in the app (#1530): a module's C model (core/hdl-c.js), the design elaborated from the project's sources (an
// HDL module, or a drawing's: its generated HDL), read-only in a document of its own: its struct, _init, _eval and a
// sequential one's _step, to use as a model of the design in C (a test bench of its own, teaching).
import { h } from './dom.js';
import { closeDoc, findDoc, openDoc } from './app.js';
import { log, showConsolePage, uiLog } from './console.js';
import { designState } from './state-design.js';
import { cModelOf } from '/core/c-model.js';
import { moduleKey } from './place-modules.js';
import { topSources } from './top-sources.js';

/** View C Model: the module's C model, generated, read-only (core/c-model.js, the MCP's related_view's too, #8644). */
export async function openCModel(mod, device = null) {   // (`device`: its place, several with one of its name, #11301)
  const r = await cModelOf(device == null ? designState.sources : topSources(designState.sources, mod, device), mod);
  if (!r.ok) {
    uiLog(`ERROR: ${r.error}`, 'err');
    if (r.elaboration) showConsolePage('errors');
    return null;
  }
  log(r.message, 'ok');
  const named = dev => ({ id: `cmodel:${moduleKey(mod, dev)}`, title: r.name }), { id } = named(device);   // (a renamed device's: web/js/device-follow.js)
  const old = findDoc(id);
  if (old) await closeDoc(old);
  const { createEditor } = await import('./editor.js');   // (the editor loaded when first used, #5093)
  const name = r.name;
  return openDoc({
    ...named(device), device, named, tooltip: `${name}, the C model of ${mod}`, icon: 'file',
    create(el, d) {
      const bar = h('div', { class: 'editor-bar' }, h('span', { class: 'gen-banner read-only' }, `Read-only, the C model of ${mod}`));   // (no name: the tab's, #2710)
      const host = h('div', { class: 'editor-host' });
      el.append(bar, host);
      d.editor = createEditor(host, { text: r.text, lang: 'c', path: name, readOnly: true });
      el.append(d.editor.status);   // (its status line, #2763)
      return { lang: 'c', destroy: () => d.editor.destroy() };
    },
  });
}
