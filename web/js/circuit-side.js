// The circuit editor's side panel (#3897, docs/CIRCUITS.md): its sections, as every editor's Properties (#2735; the parts
// library a panel of its own on the left, #4062: circuit-parts-panel.js): the selection's (a part's label, an LED's colour,
// an IC's pinout, the part's details, #4126; a wire's colour) and the circuit's (its name; its HDL's language Source Properties', #4168, #4240),
// the circuit's shown only while nothing is selected (#4303). Its edits are core/circuit-edit.js's.
import { h } from './ui.js';
import { LED_COLORS, WIRE_COLORS, CLOCK_HZ, partDefOf, mirrorable } from '/core/circuit-parts.js';
import { LM75_TEMP } from '/core/circuit-lm75.js';
import { PIR_HOLD } from '/core/circuit-pir.js';
import { formatSi } from '/core/circuit-analog-parts.js';
import { clockText } from '/core/circuit-clocks.js';
import { TIMEBASES, VSCALES, POSITION, LEVELS } from '/core/scope.js';
import { scopeSettings, scopeValue } from '/core/circuit-scope.js';
import { setPartProps, setWireProps, setCircuitSpiHz, rotatePart, mirrorPart } from '/core/circuit-edit.js';
import { deleteCable, setCableShifter, strayCables } from '/core/circuit-cables.js';
import { portName } from '/core/circuit.js';
import { partInfo } from '/core/circuit-part-info.js';
import { lockFields } from './lock-fields.js';
import { nodeFields } from './circuit-node-props.js';
import { keepPanel } from './panel-keep.js';
import { cableWiringBlock } from './circuit-cable-wiring.js';
import { isNodePart } from '/core/bench-doc.js';
import { benchDevices } from '/core/implement-in.js';

// the selected part's details (#4126, core/circuit-part-info.js): what it does; an IC's chip, family, package, supply,
// logic, delay, outputs, an input left open; a part's pins' roles (an IC's: its pinout above)
function infoBlock(info) {
  const v = (x) => h('span', { 'data-no-i18n': 'true' }, x);
  const rows = [['Chip', info.chip && v(info.chip)], ['Family', info.family && v(info.family)], ['Package', info.package && v(info.package)],
    ['Supply', info.power && v(info.power)], ['Logic', info.logic && h('span', {}, ...info.logic.map((l) => h('div', { 'data-no-i18n': 'true' }, l)))],
    ['Typical delay', info.delay && v(`${info.delay} ns`)], ['Outputs', info.openCollector && 'Open collector'],
    ['An input left open', info.openInput && (info.openInput === '1' ? 'Reads 1 (a TTL input)' : 'Reads X (unknown): connect every CMOS input')],
    // (a project's KiCad part, #4281: its file and symbol, its part number, where it comes from)
    ...kicadRows(info.kicad, v, info.pkg)].filter(([, x]) => x);
  const pins = !info.chip && info.pins.length ? h('table', { class: 'circ-info-pins' }, ...info.pins.map((q) => h('tr', {}, h('td', { class: 'n' }, String(q.n)), h('td', { 'data-no-i18n': 'true' }, q.name), h('td', {}, q.role)))) : null;
  return h('div', { class: 'circ-info' }, h('div', { class: 'circ-lib-title' }, 'Part info'), info.about ? h('div', { class: 'circ-note' }, info.about) : null, info.note ? h('div', { class: 'circ-note' }, info.note) : null,
    rows.length ? h('table', { class: 'circ-info-rows' }, ...rows.map(([k, x]) => h('tr', {}, h('th', {}, k), h('td', {}, x)))) : null, pins);
}

// (a part package's, #6394: its package, its revision and its file's SHA-256 instead of a KiCad symbol)
function kicadRows(k, v, pkg = null) {
  if (!k) return [];
  const link = /^https?:\/\//i.test(k.datasheet || '') ? h('a', { href: k.datasheet, target: '_blank', rel: 'noopener noreferrer', 'data-no-i18n': 'true' }, k.datasheet) : k.datasheet && v(k.datasheet);
  // (its test vectors' outcome, #6394 phase 3: how many pass, the first that fails)
  const tests = pkg?.tests && (pkg.tests.failed ? `${pkg.tests.failed} of ${pkg.tests.total} step(s) fail: ${pkg.tests.first}` : `${pkg.tests.total} step(s) pass`);
  const origin = pkg ? [['Part package', v(`${pkg.id} (${k.library})`)], ['Revision', pkg.revision && v(pkg.revision)], ['SHA-256', pkg.sha256 && v(pkg.sha256)], ['Tests', tests && h('span', { 'data-no-i18n': 'true' }, tests)]]
    : [['KiCad symbol', v(`${k.symbol} (${k.library})`)]];
  return [...origin, ['Part number', v(k.value)], ['HDL module', k.hdl && v(k.hdl)], ['Datasheet', link], ['Footprint', k.footprint && v(k.footprint)],
    ['Source', k.source && v(k.source)], ['Author', k.author && v(k.author)], ['Licence', k.licence && v(k.licence)]];
}

/** { renderSide } of mountCircuitEditor (M(), sel(): its current values; setM(m) and commit() an edit; status(msg, err); keep() its Keep connections). */
export function mountCircuitSide(ctx) {
  const { M, setM, sel, count = () => 1, commit, status, selSection, circBody, readOnly, trying = () => false, cableLabel = () => null, cableWiring = () => null, benchPath = () => undefined, benchOwn = () => false, deviceRename = () => null, pinsOf = () => ({}), hdl = () => ({}), keep = () => true } = ctx;
  const field = (label, input) => h('label', { class: 'asm-field' }, h('span', {}, label), input);
  const apply = (r) => { if (r.error) { status(r.error, true); renderSide(); return; } setM(r.model); commit(); };
  // a node's settings set (#6433); its language changed (#7192): its sources written by hand checked, its drawings made again
  const setNode = async (id, fields) => {
    const lang = fields.lang !== undefined || fields.vhdlStandard !== undefined || fields.verilogStandard !== undefined;
    const L = lang ? await import('./device-language-ui.js') : null;
    // (the project's bench's: one command, its drawings' files with it, #11714)
    const done = L && benchPath() === 'bench.circ.json' ? await L.languageCommand(id, fields) : null;
    if (done) { if (done.error) status(done.error, true); renderSide(); return; }
    const r = (await import('/core/bench-node.js')).setNodeProps(M(), id, fields, { path: benchPath(), sources: L ? L.uiNodeSources(M(), id) : null });
    apply(r);
    if (L && !r.error) await L.afterLanguage(M(), id, benchPath() === 'bench.circ.json');
  };

  // a chip's Implement in…: the bench's devices, the one chosen its implementation (web/js/implement-in-ui.js)
  function implementInRow(p) {
    const devs = benchDevices(M());
    const pick = h('select', { class: 'circ-implement-in', 'data-no-i18n': 'true' }, ...devs.map((x) => h('option', { value: x.id }, x.id)));
    const go = h('button', { class: 'circ-implement-go', disabled: !devs.length }, 'Implement');
    go.addEventListener('click', async () => (await import('./implement-in-ui.js')).implementInUi(p.id, pick.value));
    return field('Implement in', h('span', { class: 'circ-implement' }, pick, go));
  }

  // a part's Rotation (its quarter turns clockwise) and Mirrored (#8554: not a board's, a shield's nor a breadboard's), each
  // changed as the toolbar's Rotate and Mirror Horizontal do, about its pin 1, its wires following while Keep connections
  function orientationFields(p, d) {
    const rot = h('select', { class: 'circ-rot-in' }, ...[0, 1, 2, 3].map((k) => h('option', { value: String(k), selected: (p.rot || 0) === k, 'data-no-i18n': 'true' }, `${90 * k}°`)));
    rot.addEventListener('change', () => apply(rotatePart(M(), p.id, Number(rot.value) - (p.rot || 0), { keep: keep() })));
    if (!mirrorable(d)) return [field('Rotation', rot)];
    const mir = h('input', { type: 'checkbox', class: 'circ-mirror-in', checked: !!p.mirror });
    mir.addEventListener('change', () => apply(mirrorPart(M(), p.id, { keep: keep() })));
    return [field('Rotation', rot), field('Mirrored', mir)];
  }

  function renderSelection(selSection) {
    const s = sel();
    // (several items, #7518: how many, their ids; the one-item panel when one)
    if (s && count() > 1) { selSection.replaceChildren(h('h3', {}, `${count()} objects selected`)); return; }
    const p = s && M().parts.find((x) => x.id === s.id), w = s && M().wires.find((x) => x.id === s.id), cable = s && M().cables?.find((x) => x.id === s.id);
    if (p) {
      const d = partDefOf(p);
      // (a project's KiCad part drawn only, #4281: its name the file's)
      const kids = [h('h3', d?.kind === 'drawn' ? { 'data-no-i18n': 'true' } : {}, `${p.id}: ${d?.kind === 'drawn' ? d.kicad.value : d?.title ?? p.type}`)];
      if (d?.inputs || d?.lamps || d?.kind === 'probe') {
        const inp = h('input', { type: 'text', class: 'circ-label-in', value: p.label || '', placeholder: p.id, spellcheck: 'false' });
        inp.addEventListener('change', () => apply(setPartProps(M(), p.id, { label: inp.value.trim() })));
        kids.push(field('Label', inp));
      }
      // a switch's position as saved (Try it starts from it), a DIP switch's levers'
      const levels = (d?.inputs || []).filter((x) => x.kind === 'level').length;
      if (levels) {
        const boxes = Array.from({ length: levels }, (_, i) => h('input', { type: 'checkbox', class: 'circ-on-in', checked: levels === 1 ? !!p.on : !!p.on?.[i], title: levels === 1 ? 'On' : `Lever ${i + 1}` }));
        for (const b of boxes) b.addEventListener('change', () => apply(setPartProps(M(), p.id, { on: levels === 1 ? boxes[0].checked : boxes.map((x) => x.checked) })));
        kids.push(field(levels === 1 ? 'On' : 'Levers on', h('span', { class: 'circ-on' }, ...boxes)));
      }
      // (a temperature sensor's saved temperature, #5342)
      if (d?.kind === 'sensor') {
        const t = h('input', { type: 'number', class: 'circ-temp-in', min: String(LM75_TEMP.min), max: String(LM75_TEMP.max), step: String(LM75_TEMP.step), value: String(p.temp ?? LM75_TEMP.default) });
        t.addEventListener('change', () => apply(setPartProps(M(), p.id, { temp: Number(t.value) })));
        kids.push(field('Temperature (°C)', t));
      }
      // (what a part senses, saved: an ultrasonic sensor's distance, #5456, its `sense`)
      for (const x of d?.sense ?? []) {
        const v = h('input', { type: 'number', class: 'circ-sense-in', 'data-prop': x.prop, min: String(x.min), max: String(x.max), step: String(x.step), value: String(p[x.prop] ?? x.default) });
        v.addEventListener('change', () => apply(setPartProps(M(), p.id, { [x.prop]: Number(v.value) })));
        kids.push(field(x.label, v));
      }
      // (an analog part's values, #5382: a resistor's resistance, a capacitor's capacitance, as 4.7 kΩ or 4k7)
      for (const x of d?.values ?? []) {
        const v = h('input', { type: 'text', class: 'circ-value-in', 'data-prop': x.prop, value: formatSi(p[x.prop] ?? x.default, x.unit), spellcheck: 'false' });
        v.addEventListener('change', () => apply(setPartProps(M(), p.id, { [x.prop]: v.value })));
        kids.push(field(x.label, v));
      }
      // (a part's choices, #5384: a generator's wave)
      for (const c of d?.choices ?? []) {
        const s = h('select', { class: 'circ-choice-in', 'data-prop': c.prop }, ...c.options.map((o) => h('option', { value: o, selected: p[c.prop] === o }, o)));
        s.addEventListener('change', () => apply(setPartProps(M(), p.id, { [c.prop]: s.value })));
        kids.push(field(c.label, s));
      }
      // (an oscilloscope's settings, #5383: Try it starts from them)
      if (d?.type === 'oscilloscope') {
        // (its settings normalized: a scale CH2's following CH1's shown as it is, #8799)
        const st = scopeSettings(p);
        const sel = (prop, opts) => { const s = h('select', { class: 'circ-scope-in', 'data-prop': prop }, ...opts.map(([v, t]) => h('option', { value: String(v), selected: String(st[prop]) === String(v), ...(/\d/.test(t) ? { 'data-no-i18n': 'true' } : {}) }, t)));
          s.addEventListener('change', () => apply(setPartProps(M(), p.id, { [prop]: scopeValue(prop, s.value) }))); return s; };
        const num = (prop, attrs) => { const i = h('input', { type: 'number', class: 'circ-scope-in', 'data-prop': prop, ...attrs, value: String(st[prop]) }); i.addEventListener('change', () => apply(setPartProps(M(), p.id, { [prop]: Number(i.value) }))); return i; };
        const box = (prop) => { const i = h('input', { type: 'checkbox', class: 'circ-scope-in', 'data-prop': prop, checked: st[prop] }); i.addEventListener('change', () => apply(setPartProps(M(), p.id, { [prop]: i.checked }))); return i; };
        const scales = VSCALES.map((v) => [v, formatSi(v, 'V')]), position = { min: String(POSITION.min), max: String(POSITION.max), step: String(POSITION.step) };
        kids.push(field('Time base (per division)', sel('tdiv', TIMEBASES.map((v) => [v, formatSi(v, 's')]))),
          field('CH1 on', box('on1')), field('CH1 scale (per division)', sel('vdiv', scales)), field('CH1 position (divisions)', num('pos1', position)),
          field('CH2 on', box('on2')), field('CH2 scale (per division)', sel('vdiv2', scales)), field('CH2 position (divisions)', num('pos2', position)),
          field('Trigger source', sel('source', [[1, 'CH1'], [2, 'CH2']])), field('Trigger edge', sel('edge', [['rise', 'Rising'], ['fall', 'Falling']])),
          field('Trigger level (V)', num('level', { min: String(LEVELS.min), max: String(LEVELS.max), step: '0.1' })), field('Trigger mode', sel('mode', [['auto', 'Auto'], ['normal', 'Normal'], ['single', 'Single']])));
      }
      // (a motion sensor's hold time and jumper, #5463)
      if (d?.kind === 'pir') {
        const hold = h('input', { type: 'number', class: 'circ-hold-in', min: String(PIR_HOLD.min), max: String(PIR_HOLD.max), step: String(PIR_HOLD.step), value: String(p.hold ?? PIR_HOLD.default) });
        hold.addEventListener('change', () => apply(setPartProps(M(), p.id, { hold: Number(hold.value) })));
        const re = h('input', { type: 'checkbox', class: 'circ-retrigger-in', checked: p.retrigger !== false });
        re.addEventListener('change', () => apply(setPartProps(M(), p.id, { retrigger: re.checked })));
        kids.push(field('Hold time (s)', hold), field('Retriggering (H)', re));
      }
      if (d?.type === 'clock') {
        const hz = h('input', { type: 'text', class: 'circ-hz-in', value: clockText(p.hz ?? CLOCK_HZ.default), spellcheck: 'false' });
        hz.addEventListener('change', () => apply(setPartProps(M(), p.id, { hz: hz.value })));
        kids.push(field('Frequency (Hz)', hz));
      }
      if (d?.kind === 'output') {
        const c = h('select', { class: 'circ-color-in' }, ...LED_COLORS.map((k) => h('option', { value: k, selected: p.color === k }, k)));
        c.addEventListener('change', () => apply(setPartProps(M(), p.id, { color: c.value })));
        kids.push(field('Colour', c));
      }
      if (d) kids.push(...orientationFields(p, d));
      if (d?.dip && d.kind !== 'input' && d.pins.length === d.dip) kids.push(h('div', { class: 'circ-pinout' }, h('div', { class: 'circ-lib-title' }, `${d.kicad?.value ?? (d.chip || d.title)}: pinout`),
        h('table', {}, ...Array.from({ length: d.dip / 2 }, (_, i) => { const a = d.pins[i], b = d.pins[d.dip - 1 - i]; return h('tr', {}, h('td', { 'data-no-i18n': '' }, a.name), h('td', { class: 'n' }, String(a.n)), h('td', { class: 'n' }, String(b.n)), h('td', { 'data-no-i18n': '' }, b.name)); }))));
      // (a module's instance's parameters, #7194: its module's generics, each an integer, empty its default)
      if (d?.fromModule) {
        const mod = Object.entries(hdl().modules ?? {}).find(([k]) => k.toLowerCase() === String(d.module).toLowerCase())?.[1];
        for (const g of mod?.generics ?? []) {
          const inp = h('input', { type: 'number', step: '1', class: 'circ-generic', 'data-generic': g.name, value: p.generics?.[g.name] ?? '', placeholder: String(g.default ?? ''), 'data-no-i18n': '' });
          inp.addEventListener('change', () => apply(setPartProps(M(), p.id, { generics: { [g.name]: inp.value.trim() } })));
          kids.push(field(g.name, inp));
        }
      }
      // (a board's node settings, #6433: the System made from its bench)
      kids.push(...nodeFields(p, d, async (fields) => setNode(p.id, fields), field,
        async (op) => apply((await import('/core/bench-node.js')).editInterface(M(), p.id, op, { path: benchPath() })),
        benchOwn() ? async (to) => apply((await import('/core/bench-node.js')).renameNode(M(), p.id, to, { path: benchPath() }))
          // (a single device's: its folder with it, #7529)
          : deviceRename()?.(p) ?? null, benchOwn(), () => pinsOf(p.id)));   // (its node's id, #6683; a multi-device project's device's language its (default), #7629)
      // (a chip of the project's bench: Implement in… one of its devices, #7196)
      if (/^module:/.test(p.type) && benchPath() === 'bench.circ.json' && !readOnly) kids.push(implementInRow(p));
      if (d) kids.push(infoBlock(partInfo(p.type)));
      if (d?.inputs || d?.lamps) kids.push(h('div', { class: 'circ-note' }, `${d.inputs ? 'Input' : 'Output'} ${portName(p)}${(d.inputs || d.lamps).length > 1 ? '_…' : ''} of the HDL`));
      selSection.replaceChildren(...kids.filter(Boolean));
    } else if (w) {
      const c = h('select', { class: 'circ-color-in' }, ...WIRE_COLORS.map((k) => h('option', { value: k, selected: w.color === k }, k)));
      c.addEventListener('change', () => apply(setWireProps(M(), w.id, { color: c.value })));
      selSection.replaceChildren(h('h3', {}, `Wire ${w.id}`), field('Colour', c));
    } else if (cable) {
      // (a bench's communication cable, #6328: what it carries, its interfaces' settings; its two ends; its wires pin by
      // pin, #6657)
      const ro = (v) => h('input', { type: 'text', value: v, readOnly: true, 'data-no-i18n': 'true' }), wires = cableWiring(cable.id);
      selSection.replaceChildren(h('h3', {}, `Cable ${cable.id}`), field('Carries', ro(cableLabel(cable.id) ?? '')), field('From', ro(cable.a)), field('To', ro(cable.b)), field('Level shifter', shifterBox(cable)),
        ...(wires ? [cableWiringBlock(cable, wires)] : []));
    } else selSection.replaceChildren();
  }

  // (a cable through a level shifter on the real bench, #5498: the check compares no levels on it)
  function shifterBox(cable) {
    const box = h('input', { type: 'checkbox', class: 'circ-shifter-in', checked: !!cable.shifter, title: 'On the real bench the cable goes through a level shifter: Check Bench compares no levels on it' });
    box.addEventListener('change', () => apply(setCableShifter(M(), cable.id, box.checked)));
    return box;
  }

  function renderCircuit(circBody) {
    // (its HDL's language: Source Properties', #4240)
    circBody.replaceChildren(field('Name', h('input', { type: 'text', value: M().name, readOnly: true })));
    // (a System's bench, a circuit node holding its boards: its SPI parts' clock, #5384, #6658: its wires answer in a
    // sixteenth of its period; empty: 3.125 MHz; the System editor's node field's)
    if (M().parts.some((p) => isNodePart(partDefOf(p)))) {
      const spi = h('input', { type: 'number', class: 'asm-input circ-spi-hz', value: M().spiHz ? String(M().spiHz) : '', min: '1', placeholder: '3125000',
        title: 'its SPI parts\' SCK (a Pmod AD1, DA2): its wires answer in a sixteenth of its period; empty: 3.125 MHz' });
      spi.addEventListener('change', () => apply(setCircuitSpiHz(M(), spi.value === '' ? null : spi.value)));
      circBody.append(field('SPI clock (Hz)', spi));
    }
    // (a cable of a device no longer there, drawn nowhere, #11685: its Delete here)
    for (const c of strayCables(M())) circBody.append(h('p', { class: 'circ-stray-cable' }, h('span', {}, `Cable ${c.id}: no device '${c.device}' on the bench`), ' ',
      h('button', { type: 'button', class: 'btn', title: 'Delete the cable', disabled: locked(), onclick: () => apply(deleteCable(M(), c.id)) }, 'Delete')));
  }

  // (left as it is while it shows the same, and under the user's hands: #11009, panel-keep.js)
  const locked = () => readOnly || trying();
  const itemOf = (id) => M().parts.find((x) => x.id === id) ?? M().wires.find((x) => x.id === id) ?? M().cables?.find((x) => x.id === id) ?? null;
  const renderSide = keepPanel({
    hosts: [selSection, circBody],
    item: () => JSON.stringify([count() > 1 ? null : sel()?.id ?? null, locked()]),
    lost: (item) => { const [id] = JSON.parse(item); return locked() || (id != null && !itemOf(id)); },
    make: ([selection, circuit]) => {
      renderSelection(selection);
      renderCircuit(circuit);
      // (read only; while trying it, #5365: its fields not edited)
      if (locked()) lockFields([selection, circuit].flatMap((e) => [...e.querySelectorAll('input, select, button')]));
    },
    // (what its handlers read of the part, a rotation's angle: all but its place, which none reads)
    data: () => { const { x, y, ...rest } = itemOf(sel()?.id) ?? {}; return rest; },
    // (a part or a wire selected: its section only, the circuit's hidden, #4303)
    after: () => { circBody.parentElement.hidden = selSection.childElementCount > 0; },
  });
  return { renderSide };
}
