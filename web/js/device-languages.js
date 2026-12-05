// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Settings ▸ Device Languages… (#7192, core/device-languages.js): the language each kind of device takes when it is added
// to a bench, and New Project's; kept by the server in its config.json (`languages`, the MCP's set_device_languages
// the same), by the browser edition in its own settings (api-local.js). Loaded on first use (#5093): the dialog, and the
// language a part placed on the bench takes (web/js/circuit-editor.js).
import { api } from './api.js';
import { dialog, h } from './ui.js';
import { uiLog, commandError } from './console.js';
import { DEVICE_LANGUAGE_KINDS, deviceLanguagesOf, partLanguage } from '/core/device-languages.js';
import { partDef } from '/core/circuit-parts.js';

let cur = null;
/** The defaults set (each kind's), read from the server (or the browser edition's settings) once. */
export async function deviceLanguages() {
  if (!cur) { try { cur = deviceLanguagesOf((await api.toolchain()).config?.languages); } catch { cur = deviceLanguagesOf(null); } }
  return cur;
}

/** The fields a part of type `type` takes when it is placed on a bench: its kind's language (none for a part that is
 *  no device); the defaults read so far (deviceLanguages, which the Circuit editor asks for as it opens). */
export function placedLanguage(type) {
  const d = partDef(type);
  const f = d ? partLanguage(cur ?? deviceLanguagesOf(null), { type }, d) : {};
  return Object.keys(f).length ? f : null;
}

/** Settings ▸ Device Languages…: each kind of device's language, chosen; kept when OK. */
export async function deviceLanguagesDialog() {
  const now = await deviceLanguages();
  const sels = Object.fromEntries(DEVICE_LANGUAGE_KINDS.map((k) => [k.id, h('select', { 'data-kind': k.id }, ...k.choices.map(([id, n]) => h('option', { value: id, selected: now[k.id] === id, 'data-no-i18n': '' }, n)))]));
  const ok = await dialog({
    title: 'Device Languages', width: 460, className: 'device-languages-dialog',
    body: h('div', { class: 'form-grid' },
      ...DEVICE_LANGUAGE_KINDS.flatMap((k) => [h('label', {}, k.name), sels[k.id]]),
      h('div', { style: { gridColumn: '1 / 3', color: 'var(--grey-3)' } }, 'The language a device takes when it is added to a bench, and New Project\'s. A device keeps its own: change it in its Properties.')),
  });
  if (!ok) return;
  const next = deviceLanguagesOf(Object.fromEntries(DEVICE_LANGUAGE_KINDS.map((k) => [k.id, sels[k.id].value])));
  try {
    await api.saveToolchain({ languages: next });
    cur = next;
    uiLog(`Device languages: ${DEVICE_LANGUAGE_KINDS.map((k) => `${k.name} ${k.choices.find(([id]) => id === next[k.id])[1]}`).join(', ')}.`, 'info');
  } catch (e) { commandError('Device Languages', e.message); }
}
