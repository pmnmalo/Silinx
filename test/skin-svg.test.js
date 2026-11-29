// A skin's drawings (#6347, core/skin-svg.js): a drawing of shapes is written back as it was; each kind of attack a
// drawing could carry (a script, an event handler, a link, an image, a style, an address, an entity, a comment, text…)
// is refused with its reason; what is written back reads the same again (cleaning is idempotent); svgUrl leaves no
// character a URL or CSS reads as syntax.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSvg, svgUrl, SkinSvgError, SVG_LIMITS, SVG_NS } from '../core/skin-svg.js';

const svg = (body, attrs = 'width="20" height="10"') => `<svg xmlns="${SVG_NS}" ${attrs}>${body}</svg>`;
const refused = (text, reason) => assert.throws(() => cleanSvg(text), e => e instanceof SkinSvgError && e.message === reason, reason);

test('#6347 a drawing of shapes is written back as it was, with its size', () => {
  const good = svg('<g transform="translate(2 3) scale(.5)" stroke="#7fa6bf" stroke-width="1.1" stroke-linecap="round" fill="none">'
    + '<path d="M0-6V6M-5.2-3L5.2 3"/><circle cx="1" cy="2" r="3"/><ellipse cx="1" cy="2" rx="3" ry="2" fill="#ABC"/>'
    + '<rect x="1" y="1" width="4" height="2" rx="1" opacity=".5"/><line x1="0" y1="0" x2="4" y2="4"/>'
    + '<polyline points="0,0 1,1 2,0"/><polygon points="0 0 1 1 2 0" fill-rule="evenodd"/></g>'
    + '<defs><linearGradient id="g1" x1="0" x2="1"><stop offset="0" stop-color="#c9962a" stop-opacity="0"/><stop offset="100%" stop-color="#ffffff"/></linearGradient>'
    + '<radialGradient id="g2" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#000000"/></radialGradient></defs>'
    + '<rect width="20" height="10" fill="url(#g1)" stroke="url(#g2)"/>');
  const r = cleanSvg(good);
  assert.equal(r.svg, good.replace(/"\/>/g, '"/>'));
  assert.deepEqual([r.width, r.height], [20, 10]);
  // its size from the viewBox, when width and height are missing or in %
  assert.deepEqual((({ width, height }) => [width, height])(cleanSvg(svg('', 'viewBox="-6 -6 12 14"'))), [12, 14]);
  assert.deepEqual((({ width, height }) => [width, height])(cleanSvg(svg('', 'width="100%" viewBox="0 0 30 9"'))), [30, 9]);
  assert.equal(cleanSvg(svg('')).svg, `<svg xmlns="${SVG_NS}" width="20" height="10"/>`);
  // single quotes, spaces, a self-closing svg: written back in one form
  assert.equal(cleanSvg(`  <svg xmlns='${SVG_NS}'  width = '4' height='4' />  `).svg, `<svg xmlns="${SVG_NS}" width="4" height="4"/>`);
  assert.equal(cleanSvg(`<svg xmlns="${SVG_NS}" width="4" height="4"></svg>`).svg, `<svg xmlns="${SVG_NS}" width="4" height="4"/>`);
});

test('#6347 cleaning is idempotent: what is written back is read the same again', () => {
  for (const t of [svg('<g fill="#fff"><path d="M0 0L1 1"/></g>'), svg('<defs><linearGradient id="a"><stop offset="0" stop-color="#123456"/></linearGradient></defs><rect width="1" height="1" fill="url(#a)"/>')]) {
    const once = cleanSvg(t).svg;
    assert.equal(cleanSvg(once).svg, once);
  }
});

test('#6347 the elements a drawing may not have: refused by name', () => {
  for (const el of ['script', 'foreignObject', 'image', 'use', 'a', 'style', 'text', 'tspan', 'iframe', 'animate', 'set', 'animateTransform',
    'filter', 'feImage', 'pattern', 'mask', 'clipPath', 'symbol', 'marker', 'switch', 'title', 'desc', 'metadata', 'font', 'video', 'audio',
    'html:script', 'svg:script', 'Script', 'constructor', 'hasOwnProperty']) {
    refused(svg(`<${el}/>`), `the SVG has an element <${el}>, which a skin's drawing may not have`);
  }
  refused(svg('<script>alert(1)</script>'), "the SVG has an element <script>, which a skin's drawing may not have");
  refused(svg('<g><g><script/></g></g>'), "the SVG has an element <script>, which a skin's drawing may not have");
  refused(svg('<__proto__/>'), 'the SVG has a tag with no name');
});

test('#6347 the attributes a drawing may not have: event handlers, links, styles, classes, other namespaces', () => {
  for (const [el, a] of [['svg', 'onload="alert(1)"'], ['rect', 'onclick="x()"'], ['g', 'onmouseover="x()"'], ['path', 'style="fill:url(http://e.example/x)"'],
    ['rect', 'class="a"'], ['svg', 'xmlns:xlink="http://www.w3.org/1999/xlink"'], ['rect', 'xlink:href="http://e.example/x"'], ['rect', 'href="#a"'],
    ['rect', 'filter="url(#f)"'], ['rect', 'mask="url(#m)"'], ['rect', 'clip-path="url(#c)"'], ['circle', 'fill-opacit="1"'], ['rect', 'cursor="pointer"'],
    ['stop', 'fill="#fff"'], ['rect', 'requiredExtensions="x"'], ['rect', 'xml:base="http://e.example/"'], ['path', 'pathLength="2"']]) {
    const name = a.split('=')[0];
    const text = el === 'svg' ? `<svg xmlns="${SVG_NS}" width="4" height="4" ${a}/>`
      : el === 'stop' ? svg(`<defs><linearGradient id="g"><stop ${a}/></linearGradient></defs>`) : svg(`<${el} ${a}/>`);
    refused(text, `<${el}> has an attribute ${name}, which a skin's drawing may not have`);
  }
  refused(svg('<rect id="r"/>'), '<rect> has an id: only a gradient may have one');
});

test('#6347 values outside their grammar: an address, CSS, script, an escape that would make one', () => {
  const bad = [
    ['rect', 'fill', 'url(http://e.example/track.png)'], ['rect', 'fill', 'url(data:image/png;base64,AAAA)'], ['rect', 'fill', 'url( #g)'],
    ['rect', 'fill', 'red'], ['rect', 'fill', 'rgb(1,2,3)'], ['rect', 'fill', '#fff;background:url(x)'], ['rect', 'fill', 'javascript:alert(1)'],
    ['rect', 'fill', '#ffff'], ['rect', 'stroke', 'expression(alert(1))'], ['rect', 'width', '10em'], ['rect', 'width', 'calc(1px+2px)'],
    ['rect', 'x', '1 2'], ['rect', 'opacity', '1.5'], ['rect', 'opacity', '-1'], ['path', 'd', 'M0 0 url(x)'],
    ['g', 'transform', 'translate(1 2) url(x)'], ['g', 'transform', 'translate()'], ['g', 'transform', 'scale(1 2 3 4 5 6 7)'],
    ['g', 'stroke-linecap', 'round;x'], ['g', 'stroke-width', '1000'], ['g', 'fill-rule', 'odd'], ['polygon', 'points', '0,0 1,a'],
    ['rect', 'fill', '&#x23;fff;x'], ['rect', 'width', '1&#x3c;'], ['rect', 'fill', '&#x75;rl(http://e.example/x)'],
  ];
  const plain = v => v.replace(/&#x23;/, '#').replace(/&#x3c;/, '<').replace(/&#x75;/, 'u');
  for (const [el, a, v] of bad) refused(svg(`<${el} ${a}="${v}"/>`), `<${el}>'s ${a} "${plain(v).slice(0, 40)}" is not a value it may have`);
  // a value with < or a quote of its own: the reader refuses the tag
  refused(svg('<path d="M0 0<"/>'), '<path>\'s attributes are not name="value" pairs');
  // an escape that makes a reference is that reference (to a gradient the drawing must have)
  refused(svg('<rect fill="&#117;rl(#g)"/>'), 'url(#g) names no gradient of the drawing');
  // an escape that makes a good value is read as that value, and written back plainly
  assert.equal(cleanSvg(svg('<rect fill="&#x23;ffffff"/>')).svg, svg('<rect fill="#ffffff"/>'));
  // the svg's own xmlns, size and viewBox
  refused(`<svg xmlns="http://www.w3.org/1999/xhtml" width="4" height="4"/>`, '<svg>\'s xmlns "http://www.w3.org/1999/xhtml" is not a value it may have');
  refused('<svg width="4" height="4"/>', `<svg> has no xmlns="${SVG_NS}"`);
  refused(svg('', 'viewBox="0 0 4"'), '<svg>\'s viewBox "0 0 4" is not a value it may have');
});

test('#6347 a gradient\'s reference must name a gradient of the same drawing; ids plain and once', () => {
  refused(svg('<rect fill="url(#nope)"/>'), 'url(#nope) names no gradient of the drawing');
  refused(svg('<defs><linearGradient id="a"/><linearGradient id="a"/></defs>'), 'the id "a" is used twice');
  refused(svg('<defs><linearGradient id="a b"/></defs>'), 'the id "a b" is not a plain name');
  refused(svg('<defs><linearGradient id="1a"/></defs>'), 'the id "1a" is not a plain name');
});

test('#6347 the markup a drawing may not have: DOCTYPE and entities, comments, CDATA, processing instructions, text', () => {
  refused(`<!DOCTYPE svg [<!ENTITY x "${'a'.repeat(10)}">]>${svg('')}`, 'the SVG has a DOCTYPE, an entity or a CDATA section');
  refused(`<?xml version="1.0"?>${svg('')}`, 'the SVG has a processing instruction or an XML declaration');
  refused(svg('<!-- hello -->'), 'the SVG has a comment');
  refused(svg('<![CDATA[<script>x</script>]]>'), 'the SVG has a DOCTYPE, an entity or a CDATA section');
  refused(svg('<?xml-stylesheet href="http://e.example/x.css"?>'), 'the SVG has a processing instruction or an XML declaration');
  refused(svg('Silinx'), 'the SVG has text ("Silinx"): a skin\'s drawing has shapes only');
  refused(`${svg('')}x`, 'the SVG has text ("x"): a skin\'s drawing has shapes only');
  refused(svg('&x;'), 'the SVG has text ("&x;"): a skin\'s drawing has shapes only');
});

test('#6347 a drawing\'s structure: one <svg> first, elements in their places, tags closed, attributes well formed', () => {
  refused('<g/>', 'the SVG starts with <g>, not <svg>');
  refused(`${svg('')}${svg('')}`, 'the SVG has more than one <svg>');
  refused(svg('<svg/>'), '<svg> may not be inside <svg>');
  refused(svg('<stop/>'), '<stop> may not be inside <svg>');
  refused(svg('<linearGradient id="a"/>'), '<linearGradient> may not be inside <svg>');
  refused(svg('<defs><rect/></defs>'), '<rect> may not be inside <defs>');
  refused(svg('<g>'), 'the SVG closes <svg>, which is not open');
  refused(`<svg xmlns="${SVG_NS}"><g>`, 'the SVG does not close <g>');
  refused(svg('</g>'), 'the SVG closes <g>, which is not open');
  refused(`<svg xmlns="${SVG_NS}" width="4"`, 'the SVG ends inside a tag');
  refused(svg('<rect x=1/>'), '<rect>\'s attributes are not name="value" pairs');
  refused(svg('<rect x="1"y="2"/>'), '<rect>\'s attributes are not name="value" pairs');
  refused(svg('<rect x="1" x="2"/>'), '<rect> has the attribute x twice');
  refused(svg('<rect x="1>2"/>'), '<rect>\'s attributes are not name="value" pairs');
  refused(svg('< rect/>'), 'the SVG has a tag with no name');
  refused('', 'the SVG has no <svg> element');
  assert.throws(() => cleanSvg(null), { message: 'the drawing is not a text' });
});

test('#6347 the limits: size, depth, number of elements', () => {
  refused(svg(`<path d="${'M0 0'.repeat(SVG_LIMITS.bytes / 4)}"/>`), `the SVG is over ${SVG_LIMITS.bytes / 1024} KB`);
  refused(svg('<g>'.repeat(SVG_LIMITS.depth) + '</g>'.repeat(SVG_LIMITS.depth)), `the SVG nests deeper than ${SVG_LIMITS.depth} elements`);
  assert.ok(cleanSvg(svg('<g>'.repeat(SVG_LIMITS.depth - 1) + '</g>'.repeat(SVG_LIMITS.depth - 1))));
  refused(svg('<rect/>'.repeat(SVG_LIMITS.elements)), `the SVG has more than ${SVG_LIMITS.elements} elements`);
  // a long name with no '=' does not slow the reader (no backtracking)
  const t0 = Date.now();
  assert.throws(() => cleanSvg(svg(`<rect ${'a'.repeat(12000)}/>`)));
  assert.ok(Date.now() - t0 < 500);
});

test('#6347 svgUrl: no quote, parenthesis or backslash left for CSS to read', () => {
  const u = svgUrl(svg('<rect fill="#fff"/>'));
  assert.match(u, /^url\("data:image\/svg\+xml,[A-Za-z0-9%._~-]*"\)$/);
  assert.equal(decodeURIComponent(u.slice(24, -2)), svg('<rect fill="#fff"/>'));
});
