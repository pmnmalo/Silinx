// Edit ▸ Cut, Copy, Paste and Delete, out of web/js/app.js: what the active editor, or the field in focus, does with the
// app's clipboard (web/js/clipboard.js).
import { writeClip, readClip, canPasteText } from './clipboard.js';
import { docsState } from './state-docs.js';

// Cut / Copy / Paste / Delete (Edit menu, toolbar, #677): the active editor's. A text editor's selection through
// the app's clipboard (web/js/clipboard.js); a drawing editor's by its own copy / paste (its selection, pasted
// with fresh names)
export const textClip = ed => {
  const ro = () => !!ed.view?.state.readOnly;
  const done = () => ed.focus();
  return {
    canCopy: () => ed.somethingSelected(), canDelete: () => !ro() && ed.somethingSelected(), canPaste: () => !ro() && canPasteText(),
    copy() { if (ed.somethingSelected()) writeClip('text', ed.getSelection()); done(); },
    cut() { if (!ed.somethingSelected() || ro()) return; writeClip('text', ed.getSelection()); ed.replaceSelection(''); done(); },
    async paste() { const t = await readClip('text'); if (t != null && !ro()) ed.replaceSelection(t); done(); },
    deleteSelection() { if (!ro()) ed.replaceSelection(''); done(); },
  };
};
// a text field in focus (a drawing's name, an expression, a property): its own selection
const fieldClip = el => {
  const ro = () => el.readOnly || el.disabled;
  const any = () => el.selectionEnd > el.selectionStart;
  const put = t => { el.setRangeText(t, el.selectionStart, el.selectionEnd, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); };
  return {
    canCopy: any, canDelete: () => !ro() && any(), canPaste: () => !ro() && canPasteText(),
    copy() { if (any()) writeClip('text', el.value.slice(el.selectionStart, el.selectionEnd)); el.focus(); },
    cut() { if (!any() || ro()) return; writeClip('text', el.value.slice(el.selectionStart, el.selectionEnd)); put(''); },
    async paste() { const t = await readClip('text'); if (t != null && !ro()) put(el.tagName === 'INPUT' ? t.replace(/\r?\n/g, ' ') : t); },
    deleteSelection() { if (!ro()) put(''); },
  };
};
const focusedField = () => {
  const el = document.activeElement;
  return el && !el.closest('.cm-editor, .dlg-overlay') && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|url|)$/i.test(el.getAttribute('type') || ''))) ? el : null;
};
const clipEditor = d => {
  const f = focusedField();
  if (f) return fieldClip(f);
  if (!d) return null;
  if (d.editor) return textClip(d.editor);
  const x = d.schEditor || d.asmEditor || d.fsmEditor || d.ttEditor || d.petriEditor || d.circuitEditor;
  return x?.copy ? x : null;
};
export const canCopyAny = () => !!clipEditor(docsState.active)?.canCopy();
export const canPasteAny = () => !!clipEditor(docsState.active)?.canPaste();
export const canDeleteAny = () => { const c = clipEditor(docsState.active); return !!c && !!(c.canDelete ? c.canDelete() : c.canCopy()); };
export const cutAny = () => clipEditor(docsState.active)?.cut();
export const copyAny = () => clipEditor(docsState.active)?.copy();
export const pasteAny = () => clipEditor(docsState.active)?.paste();
export const deleteAny = () => clipEditor(docsState.active)?.deleteSelection();
