// VHDL's configurations (#10264), as methods of the parser (Object.assign(Parser.prototype, configurationMethods) in
// parser.js). A configuration specification, `for u1 : t use entity work.t(rtl);` in a declarative part, gives the component's
// instances of its region their entity and architecture (IEEE 1076-1993, 5.2), here, so that every reader of the instances
// has them. A configuration declaration, a unit of its own, is not applied: what it chooses is kept (`configurations`), and
// refused when the library is built if it is not what is taken without it (../architectures.js configurationErrors).

// the associations that connect each name to itself, what no map gives
const sameNames = list => list.every(a => a.port && !a.formal && a.expr?.op === 'ref' && a.expr.name === a.port);

/** Parser's methods of this part, assigned to its prototype by parser.js. */
export const configurationMethods = {
  /** `u1, u2 : t` / `all : t` / `others : t`, after `for`: { labels: [{ name, loc }] or 'all' or 'others', component }. */
  parseInstanceList() {
    let labels;
    if (this.acceptKw('all')) labels = 'all';
    else if (this.acceptKw('others')) labels = 'others';
    else {
      labels = [];
      do { const loc = this.loc(); labels.push({ name: this.expectId('instance label'), loc }); } while (this.acceptOp(','));
    }
    this.expectOp(':');
    let component = this.expectId('component name');
    while (this.acceptOp('.')) component = this.expectId('component name');
    return { labels, component };
  },

  /** A binding, after `use`: { entity, arch (or null), loc, unsupported: why it cannot be applied (or none) }. */
  parseBinding() {
    const loc = this.loc();
    if (this.acceptKw('open')) return { loc, unsupported: "'use open' is not supported" };
    if (this.acceptKw('configuration')) {
      do { this.expectId('configuration name'); } while (this.acceptOp('.'));
      return { loc, unsupported: "'use configuration' is not supported: name the entity and its architecture" };
    }
    this.expectKw('entity');
    let entity = this.expectId('entity name'), arch = null;
    while (this.acceptOp('.')) entity = this.expectId('entity name');
    if (this.acceptOp('(')) { arch = this.expectId('architecture name'); this.expectOp(')'); }
    let same = true;
    for (const map of ['generic', 'port']) {
      if (!this.isKw(map)) continue;
      this.next();
      this.expectKw('map');
      if (!sameNames(this.parseAssocList())) same = false;
    }
    return { loc, entity, arch, ...(same ? {} : { unsupported: "a configuration's generic map or port map is not supported: write it in the instance" }) };
  },

  /** `for … : t use …;` in a declarative part: kept in its region, applied at its end (bindInstances). */
  parseConfigurationSpecification() {
    this.expectKw('for');
    const list = this.parseInstanceList();
    this.expectKw('use');
    const b = this.parseBinding();
    this.expectOp(';');
    if (this.isKw('end') && this.isKw('for', 1)) { this.next(); this.next(); this.expectOp(';'); }
    if (b.unsupported) this.diag(b.unsupported, b.loc);
    else this.region?.bindings.push({ ...list, ...b });
  },

  /** The configuration specifications of a region applied to its component instances (region.instances). */
  bindInstances(region) {
    const left = new Set(region.instances);
    for (const b of region.bindings) {
      const of = [...left].filter(it => it.module === b.component);
      const mine = b.labels === 'all' || b.labels === 'others' ? of : b.labels.flatMap(({ name, loc }) => {
        const it = of.find(x => x.name === name);
        if (!it) this.diag(`configuration specification: no instance '${name}' of the component '${b.component}' in its region`, loc);
        return it ? [it] : [];
      });
      for (const it of mine) {
        left.delete(it);
        if (b.entity !== it.module) { it.component = it.module; it.module = b.entity; }
        if (b.arch) it.arch = b.arch;
      }
    }
  },

  /** A configuration declaration: what it chooses, { name, entity, arch, archLoc, bindings: [{ component, entity, arch, loc,
   *  unsupported }], loc }. Its blocks and generates are only passed through. */
  parseConfiguration() {
    const tok = this.expectKw('configuration');
    const c = { name: this.expectId('configuration name'), entity: null, arch: null, archLoc: null, bindings: [], loc: this.loc(tok) };
    this.expectKw('of');
    c.entity = this.expectId('entity name');
    this.expectKw('is');
    let depth = 0, component = null;
    while (!this.atEof()) {
      if (this.isKw('for')) {
        this.next();
        if (depth++ === 0) { c.archLoc = this.loc(); c.arch = this.expectId('architecture name'); }
        else if (this.isKw('all') || this.isKw('others') || (this.isId() && (this.isOp(':', 1) || this.isOp(',', 1)))) component = this.parseInstanceList().component;
        continue;
      }
      if (this.isKw('end')) {
        if (this.isKw('for', 1)) { depth--; this.next(); this.next(); continue; }
        if (depth <= 0) { this.next(); this.endOf('configuration'); return c; }
      }
      if (component && this.isKw('use') && ['entity', 'open', 'configuration'].some(k => this.isKw(k, 1))) {
        this.next();
        c.bindings.push({ component, ...this.parseBinding() });
        continue;
      }
      this.next();
    }
    this.fail('unterminated configuration declaration', tok);
  },
};
