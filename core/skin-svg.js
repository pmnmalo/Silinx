// A skin's drawings (#6347): an SVG that a skin, Silinx's own or a user's, puts in one of its places (the bar's empty
// space, the strip under it, the logo's badge or cap). Not cleaned of what is dangerous but rebuilt from what is
// allowed: a strict reader takes only plain elements and attributes (no DOCTYPE, entity, comment, CDATA, processing
// instruction or text), each element and attribute is one of a short list of shapes, and each value must match its
// grammar (numbers, a path's data, a transform, a colour, a reference to a gradient of the same drawing). Anything
// else refuses the whole drawing, with the reason. The drawing written back has only what was checked, so no script,
// event handler, link, style, image, font or address (url(…) other than #id) can reach the page; the page then shows
// it as an image (data:image/svg+xml), where browsers run no script and load nothing. No Node or DOM API.

/** The most a drawing may weigh (its text), how deep its elements may nest, and how many it may have. */
export const SVG_LIMITS = Object.freeze({ bytes: 16384, depth: 12, elements: 400 });
export const SVG_NS = 'http://www.w3.org/2000/svg';

export class SkinSvgError extends Error {}
const fail = msg => { throw new SkinSvgError(msg); };

// the values' grammars
const NUM = '[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][-+]?\\d+)?';
const num = new RegExp(`^${NUM}$`);
const len = new RegExp(`^${NUM}(?:px|%)?$`);
const nums = new RegExp(`^\\s*${NUM}(?:(?:\\s*,\\s*|\\s+)${NUM})*\\s*$`);
const pathData = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]*$/;
const transform = new RegExp(`^\\s*(?:(?:matrix|translate|scale|rotate|skewX|skewY)\\s*\\(\\s*${NUM}(?:(?:\\s*,\\s*|\\s+)${NUM}){0,5}\\s*\\)\\s*,?\\s*)+$`);
const hex = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const ID = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const ref = /^url\(#([A-Za-z][A-Za-z0-9_-]{0,31})\)$/;
const opacity = v => num.test(v) && Number(v) >= 0 && Number(v) <= 1;
const enumOf = (...a) => v => a.includes(v);

// a paint: a colour, none, or a gradient of this drawing (checked once the drawing is read: refs)
const paint = (v, refs) => {
  if (v === 'none' || hex.test(v)) return true;
  const m = ref.exec(v);
  if (m) { refs.push(m[1]); return true; }
  return false;
};
const PAINT = {
  fill: paint, stroke: paint, opacity, 'fill-opacity': opacity, 'stroke-opacity': opacity,
  'stroke-width': v => num.test(v) && Number(v) >= 0 && Number(v) <= 100,
  'stroke-linecap': enumOf('butt', 'round', 'square'), 'stroke-linejoin': enumOf('miter', 'round', 'bevel'),
  'fill-rule': enumOf('nonzero', 'evenodd'), transform: v => transform.test(v),
};
const geo = (...names) => Object.fromEntries(names.map(n => [n, v => len.test(v)]));
// the elements a drawing may have, and the attributes of each (with their grammars)
const ELEMENTS = {
  svg: { xmlns: v => v === SVG_NS, width: v => len.test(v), height: v => len.test(v), viewBox: v => nums.test(v) && v.trim().split(/[\s,]+/).length === 4,
    preserveAspectRatio: v => /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(v), ...PAINT },
  g: { ...PAINT },
  defs: {},
  path: { d: v => pathData.test(v), ...PAINT },
  circle: { ...geo('cx', 'cy', 'r'), ...PAINT },
  ellipse: { ...geo('cx', 'cy', 'rx', 'ry'), ...PAINT },
  rect: { ...geo('x', 'y', 'width', 'height', 'rx', 'ry'), ...PAINT },
  line: { ...geo('x1', 'y1', 'x2', 'y2'), ...PAINT },
  polyline: { points: v => nums.test(v), ...PAINT },
  polygon: { points: v => nums.test(v), ...PAINT },
  linearGradient: { ...geo('x1', 'y1', 'x2', 'y2'), gradientTransform: v => transform.test(v),
    gradientUnits: enumOf('userSpaceOnUse', 'objectBoundingBox'), spreadMethod: enumOf('pad', 'reflect', 'repeat') },
  radialGradient: { ...geo('cx', 'cy', 'r', 'fx', 'fy'), gradientTransform: v => transform.test(v),
    gradientUnits: enumOf('userSpaceOnUse', 'objectBoundingBox'), spreadMethod: enumOf('pad', 'reflect', 'repeat') },
  stop: { offset: v => len.test(v), 'stop-color': v => hex.test(v), 'stop-opacity': opacity },
};
// where each element may be: a gradient only in defs, a stop only in a gradient, the rest in svg or g
const PARENTS = { svg: [null], g: ['svg', 'g'], defs: ['svg'], linearGradient: ['defs'], radialGradient: ['defs'], stop: ['linearGradient', 'radialGradient'] };
const SHAPE_PARENTS = ['svg', 'g'];
const GRADIENTS = new Set(['linearGradient', 'radialGradient']);
// the five escapes XML predefines, and a character reference (none of them is needed by a value that passes its
// grammar: they are read only to refuse their result plainly)
const ESC = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = s => s.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([0-9a-fA-F]{1,6}));/g, (m, n, d, x) => (n ? ESC[n] : String.fromCodePoint(Number(d ?? `0x${x}`))));

/** The SVG's tree, read strictly: [{ name, attrs: [[name, value]…], children }]; throws SkinSvgError. */
function read(text, what) {
  let p = 0, count = 0;
  const n = text.length, stack = [], root = { name: null, children: [] };
  const top = () => stack[stack.length - 1] || root;
  while (p < n) {
    const lt = text.indexOf('<', p);
    const between = text.slice(p, lt < 0 ? n : lt);
    if (between.trim()) fail(`the SVG has text ("${between.trim().slice(0, 20)}"): ${what} has shapes only`);
    if (lt < 0) break;
    const c = text[lt + 1];
    if (c === '!') fail(text.startsWith('<!--', lt) ? 'the SVG has a comment' : 'the SVG has a DOCTYPE, an entity or a CDATA section');
    if (c === '?') fail('the SVG has a processing instruction or an XML declaration');
    const gt = text.indexOf('>', lt);
    if (gt < 0) fail('the SVG ends inside a tag');
    const tag = text.slice(lt + 1, gt);
    p = gt + 1;
    if (tag.startsWith('/')) {
      const name = tag.slice(1).trim();
      if (!stack.length || stack[stack.length - 1].name !== name) fail(`the SVG closes <${name}>, which is not open`);
      stack.pop();
      continue;
    }
    const self = tag.endsWith('/');
    const body = self ? tag.slice(0, -1) : tag;
    const m = /^([A-Za-z][\w:.-]*)/.exec(body);
    if (!m) fail('the SVG has a tag with no name');
    const name = m[1];
    if (!Object.hasOwn(ELEMENTS, name)) fail(`the SVG has an element <${name}>, which ${what} may not have`);
    const parent = top().name;
    if (!(PARENTS[name] || SHAPE_PARENTS).includes(parent)) fail(parent ? `<${name}> may not be inside <${parent}>` : `the SVG starts with <${name}>, not <svg>`);
    if (++count > SVG_LIMITS.elements) fail(`the SVG has more than ${SVG_LIMITS.elements} elements`);
    if (stack.length >= SVG_LIMITS.depth) fail(`the SVG nests deeper than ${SVG_LIMITS.depth} elements`);
    // the attributes: name="value" or name='value', separated by spaces, nothing else
    const attrs = [], seen = new Set(), rest = body.slice(name.length);
    const A = /\s+([A-Za-z][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    let q = 0;
    while (q < rest.length) {
      if (/^\s*$/.test(rest.slice(q))) break;
      A.lastIndex = q;
      const a = A.exec(rest);
      if (!a) fail(`<${name}>'s attributes are not name="value" pairs`);
      q = A.lastIndex;
      const an = a[1];
      if (seen.has(an)) fail(`<${name}> has the attribute ${an} twice`);
      seen.add(an);
      attrs.push([an, unescape(a[2] ?? a[3])]);
    }
    const el = { name, attrs, children: [] };
    if (name === 'svg' && root.children.length) fail('the SVG has more than one <svg>');
    top().children.push(el);
    if (!self) stack.push(el);
  }
  if (stack.length) fail(`the SVG does not close <${stack[stack.length - 1].name}>`);
  if (root.children.length !== 1) fail('the SVG has no <svg> element');
  return root.children[0];
}

/** A skin's drawing checked and written back with only what was checked: { svg, width, height } (its size from width
 *  and height, else from viewBox); throws SkinSvgError with the reason it is refused. `what`: the drawing as the
 *  reasons name it (a part's, #6394). */
export function cleanSvg(text, { what = "a skin's drawing" } = {}) {
  if (typeof text !== 'string') fail('the drawing is not a text');
  if (new TextEncoder().encode(text).length > SVG_LIMITS.bytes) fail(`the SVG is over ${SVG_LIMITS.bytes / 1024} KB`);
  const tree = read(text.trim(), what);
  const ids = new Set(), refs = [];
  const walk = el => {
    const allowed = ELEMENTS[el.name];
    for (const [an, v] of el.attrs) {
      if (an === 'id') {
        if (!GRADIENTS.has(el.name)) fail(`<${el.name}> has an id: only a gradient may have one`);
        if (!ID.test(v)) fail(`the id "${v.slice(0, 32)}" is not a plain name`);
        if (ids.has(v)) fail(`the id "${v}" is used twice`);
        ids.add(v);
        continue;
      }
      if (!Object.hasOwn(allowed, an)) fail(`<${el.name}> has an attribute ${an}, which ${what} may not have`);
      if (!allowed[an](v, refs)) fail(`<${el.name}>'s ${an} "${v.slice(0, 40)}" is not a value it may have`);
    }
    el.children.forEach(walk);
  };
  walk(tree);
  if (!tree.attrs.some(([a]) => a === 'xmlns')) fail(`<svg> has no xmlns="${SVG_NS}"`);
  for (const r of refs) if (!ids.has(r)) fail(`url(#${r}) names no gradient of the drawing`);
  const write = el => {
    const a = el.attrs.map(([k, v]) => ` ${k}="${v}"`).join('');
    return el.children.length ? `<${el.name}${a}>${el.children.map(write).join('')}</${el.name}>` : `<${el.name}${a}/>`;
  };
  const attr = k => tree.attrs.find(([a]) => a === k)?.[1];
  const vb = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const size = (k, i) => { const v = attr(k); return v && !v.endsWith('%') ? parseFloat(v) : vb ? vb[i] : null; };
  return { svg: write(tree), width: size('width', 2), height: size('height', 3) };
}

/** A checked drawing as a CSS image value: url("data:image/svg+xml,…"), every character a URL or CSS could read as
 *  syntax percent-encoded. */
export const svgUrl = svg => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}")`;
