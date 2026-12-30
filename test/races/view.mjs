// CodeMirror's view with no page, for the random search of live sharing's races: a state, its transactions dispatched, its
// plugins updated, in the order @codemirror/view does (state first, then each plugin's update, then the listeners). The
// extensions that only draw are none.
import { EditorState, Facet, StateEffect } from '@codemirror/state';

const plugins = Facet.define(), listeners = Facet.define();
const none = () => [];

export class ViewPlugin {
  constructor(create) { this.create = create; this.extension = plugins.of(this); }
  static define(create) { return new ViewPlugin(create); }
  static fromClass(C) { return new ViewPlugin(view => new C(view)); }
}

export class EditorView {
  constructor({ doc = '', extensions = [], state = null }) {
    this.state = state ?? EditorState.create({ doc, extensions });
    this.dom = { isConnected: true, addEventListener() {}, setAttribute() {} };
    this.on = new Map();
    this.dispatch = this.dispatch.bind(this);
    this.follow();
  }
  // (the plugins of the configuration as it is now: those gone ended, the new ones made)
  follow() {
    const now = this.state.facet(plugins);
    for (const [p, v] of this.on) if (!now.includes(p)) { this.on.delete(p); v.destroy?.(); }
    for (const p of now) if (!this.on.has(p)) this.on.set(p, p.create(this));
  }
  dispatch(...input) {
    if (this.updating) throw new Error('Calls to EditorView.update are not allowed while an update is in progress');
    const tr = input.length === 1 && input[0].startState ? input[0] : this.state.update(...input);
    const startState = this.state;
    const update = { view: this, state: tr.state, startState, transactions: [tr], changes: tr.changes, docChanged: tr.docChanged, selectionSet: !!tr.selection };
    this.state = tr.state;
    const was = new Set(this.on.keys());
    this.updating = true;
    try {
      this.follow();
      for (const [p, v] of this.on) if (was.has(p)) v.update?.(update);
    } finally { this.updating = false; }
    for (const f of this.state.facet(listeners)) f(update);
  }
  destroy() { this.dom.isConnected = false; for (const v of this.on.values()) v.destroy?.(); this.on.clear(); }
  static updateListener = listeners;
  static domEventHandlers = none;
  static theme = none;
  static baseTheme = none;
  static decorations = Facet.define();
  static lineWrapping = [];
  static editable = Facet.define();
}
export const Decoration = { none: [], mark: none, widget: none, line: none, set: none };
export class WidgetType {}
export class GutterMarker {}
export class RectangleMarker {}
export class MatchDecorator {}
export class BlockInfo {}
export class BlockWrapper {}
export class ViewUpdate {}
export const keymap = Facet.define(), showPanel = Facet.define(), showTooltip = Facet.define();
export const Direction = { LTR: 0, RTL: 1 }, BlockType = {}, logException = e => { throw e; };
export const gutter = none;
export const layer = none, runScopeHandlers = () => false, getPanel = () => null, getTooltip = () => null;
export { StateEffect };
