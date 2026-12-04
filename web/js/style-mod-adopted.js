// style-mod, the style sheets of CodeMirror's modules, with its rules in a constructed sheet of the document rather
// than a <style> element (#6926: the pages' Content-Security-Policy applies no inline style sheet but the page's own, by
// hash; a constructed sheet is none). The page's import map names this module for @codemirror/view's 'style-mod' (a
// scope: this module's own is style-mod itself), and so does the single file's bundle (scripts/build-standalone.mjs);
// a shadow root, or a browser with no constructed sheets, as style-mod does.
import { StyleModule as Base } from 'style-mod';

const sets = new WeakMap();   // document -> { sheet, modules }

export class StyleModule extends Base {
  /** As style-mod's mount: the modules' rules in `root`, once each, in the order given (a later one's after). */
  static mount(root, modules, options) {
    const win = root.defaultView;
    if (!root.head || !root.adoptedStyleSheets || !win?.CSSStyleSheet) return Base.mount(root, modules, options);
    let set = sets.get(root);
    if (!set) sets.set(root, set = { sheet: new win.CSSStyleSheet(), modules: [] });
    let pos = 0, j = 0;   // (the rule offset, the index into set.modules: style-mod's own ordering)
    for (const mod of Array.isArray(modules) ? modules : [modules]) {
      let index = set.modules.indexOf(mod);
      if (index < j && index > -1) {   // (an ordering conflict: the module moved after)
        set.modules.splice(index, 1);
        for (let k = 0; k < mod.rules.length; k++) set.sheet.deleteRule(rulesBefore(set, index));
        pos -= mod.rules.length;
        j--;
        index = -1;
      }
      if (index === -1) {
        set.modules.splice(j++, 0, mod);
        for (const rule of mod.rules) set.sheet.insertRule(rule, pos++);
      } else {
        while (j < index) pos += set.modules[j++].rules.length;
        pos += mod.rules.length;
        j++;
      }
    }
    if (!root.adoptedStyleSheets.includes(set.sheet)) root.adoptedStyleSheets = [set.sheet, ...root.adoptedStyleSheets];
  }
}

// the offset of the first rule of set.modules[index]
const rulesBefore = (set, index) => set.modules.slice(0, index).reduce((n, m) => n + m.rules.length, 0);
