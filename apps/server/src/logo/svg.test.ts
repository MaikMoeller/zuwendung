import { expect, it } from "vitest";
import { checkSvg, maxLogoBytes } from "./svg.ts";

const check = (text: string) => checkSvg(new TextEncoder().encode(text));
const svg = (inner: string, attributes = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"${attributes}>${inner}</svg>`;

it("accepts what drawing programs export for a logo", () => {
  for (const text of [
    svg(""),
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
    `\uFEFF<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!-- Generator: Testprogramm -->\n${svg("<title>Verein &amp; Freunde &#169;</title>")}\n`,
    svg('<g id="Ebene_1" data-name="Ebene 1"><path d="M0 0h10v10z" fill="#123456"/></g>'),
    svg(
      '<defs><linearGradient id="a"><stop offset="0" stop-color="red"/></linearGradient><linearGradient id="b" xlink:href="#a"/></defs><rect width="10" height="10" fill="url(#b)" transform="rotate (45) translate(1,2)"/>',
    ),
    svg(
      `<style type="text/css">.st0{fill:#FFF;clip-path:url('#a')}</style><circle class="st0" r="2"/>`,
    ),
    svg("<style><![CDATA[.a{fill:rgb(1,2,3)}]]></style>"),
    svg('<symbol id="s"><path d="M0 0"/></symbol><use href="#s" x="1"/><use xlink:href="#s"/>'),
    `<?xml version = "1.0" encoding = 'utf-8' ?>${svg("")}`,
    svg('<g id="Logo@2x (1)" class="a@b"><path d="M0 0"/></g>'),
    svg('<path id="a"/><clipPath id="b"><use xlink:href="#a"/></clipPath><g clip-path="url(#b)"/>'),
    svg(`<text style="font-family:'Testschrift'" x='1'>Grün > Blau</text>`),
  ])
    expect(check(text), text).toBeNull();
});

const refused = (reason: string, cases: string[]) => {
  for (const text of cases) expect(check(text)?.reason, text).toBe(reason);
};

it("refuses elements outside the list, whatever they are called", () => {
  refused("element", [
    svg("<script>alert(1)</script>"),
    svg("<SCRIPT>alert(1)</SCRIPT>"),
    svg('<script href="#a"/>'),
    svg("<foreignObject><body/></foreignObject>"),
    svg('<iframe src="x"/>'),
    svg('<a href="#x"><path/></a>'),
    svg('<image href="#x"/>'),
    svg('<feImage href="#x"/>'),
    svg('<animate attributeName="href" to="javascript:alert(1)"/>'),
    svg('<use href="#a"><set attributeName="href" to="https://a.example.invalid"/></use>'),
    svg("<metadata/>"),
    // A prefix can stand for any namespace, also for SVG or XHTML.
    svg('<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>'),
    svg('<h:img xmlns:h="http://www.w3.org/1999/xhtml" src="x"/>'),
    svg("<style><script/></style>"),
  ]);
  expect(check(svg("<script/>"))).toEqual({ reason: "element", detail: "script" });
});

it("refuses attributes outside the list", () => {
  refused("attribute", [
    svg("", ' onload="alert(1)"'),
    svg("", ' ONLOAD="alert(1)"'),
    svg("", "\nonload\n=\n'alert(1)'"),
    svg('<path onclick="alert(1)"/>'),
    svg('<path ev:event="click"/>'),
    svg('<path x:href="https://a.example.invalid" xmlns:x="http://www.w3.org/1999/xlink"/>'),
    svg('<path src="x"/>'),
    svg('<g xml:base="https://a.example.invalid"/>'),
    svg('<g xmlns="http://www.w3.org/1999/xhtml"/>'),
    svg('<g xmlns:xlink="http://www.w3.org/1999/xhtml"/>'),
  ]);
  expect(check(svg("", ' onload="alert(1)"'))?.detail).toBe("onload");
});

it("refuses every reference that leaves the file", () => {
  refused("reference", [
    svg('<use href="https://a.example.invalid/x.svg#a"/>'),
    svg('<use xlink:href="//a.example.invalid/x.svg#a"/>'),
    svg('<use href="x.svg#a"/>'),
    svg('<use href=" #a"/>'),
    svg('<use href="#"/>'),
    svg('<use href=""/>'),
    svg('<use href="data:image/svg+xml;base64,AAAA#a"/>'),
    svg('<use href="java&#115;cript:alert(1)"/>'),
    svg('<use href="&#x6A;avascript:alert(1)"/>'),
    svg('<path fill="url(https://a.example.invalid/#a)"/>'),
    svg("<path fill=\"URL( 'https://a.example.invalid' )\"/>"),
    svg('<path fill="url&#40;https://a.example.invalid)"/>'),
    svg('<path fill="url(#a) url(//a.example.invalid)"/>'),
    svg('<path fill="url(#a"/>'),
    svg('<path style="fill:url(data:image/png;base64,AAAA)"/>'),
  ]);
});

it("refuses styles that could load something, also when disguised", () => {
  refused("reference", [
    svg("<style>.a{fill:url(https://a.example.invalid)}</style>"),
    svg("<style>.a{fill:&#117;rl(https://a.example.invalid)}</style>"),
    svg("<style>.a{fill:u<!-- x -->rl(https://a.example.invalid)}</style>"),
    svg("<style>.a{fill:ur<![CDATA[l(https://a.example.invalid)]]>}</style>"),
    svg("<style>/* url(https://a.example.invalid) */</style>"),
  ]);
  refused("style", [
    svg('<style>@import "https://a.example.invalid/a.css";</style>'),
    svg("<style>@IMPORT url(#a);</style>"),
    svg("<style>&#64;import 'a.css';</style>"),
    svg('<style>@font-face{font-family:x;src:local("x")}</style>'),
    svg("<style>.a{fill:\\75rl(https://a.example.invalid)}</style>"),
    svg('<path style="fill:u\\72 l(https://a.example.invalid)"/>'),
    svg('<path fill="u\\72l(https://a.example.invalid)"/>'),
    svg('<style>.a{background:image-set("https://a.example.invalid/a.png" 1x)}</style>'),
    svg('<path style="width:expression(alert(1))"/>'),
    svg('<path fill="src(&quot;https://a.example.invalid&quot;)"/>'),
  ]);
});

it("refuses document types, entities and processing instructions", () => {
  refused("doctype", [
    `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${svg("")}`,
    `<!doctype svg [<!ENTITY a "b">]>${svg("<text>&a;</text>")}`,
    svg("<!ENTITY a 'b'>"),
  ]);
  refused("entity", [
    svg("<text>&a;</text>"),
    svg('<path id="&nbsp;"/>'),
    svg("<text>&AMP;</text>"),
  ]);
  refused("instruction", [
    `<?xml-stylesheet href="https://a.example.invalid/a.css"?>${svg("")}`,
    `<?xml version="1.0"?><?xml-stylesheet href="a.css"?>${svg("")}`,
    svg("<?php echo 1 ?>"),
    ` <?xml version="1.0"?>${svg("")}`,
    // Another encoding would make the browser read other characters than this check.
    `<?xml version="1.0" encoding="UTF-7"?>${svg("")}`,
    `<?xml version="1.1"?>${svg("")}`,
  ]);
});

it("refuses anything that is not one well-formed svg element", () => {
  refused("not_svg", [
    "",
    "Kein Bild",
    "<html><svg/></html>",
    "<svg/>",
    '<SVG xmlns="http://www.w3.org/2000/svg"/>',
    '<s:svg xmlns:s="http://www.w3.org/2000/svg"/>',
    '{"svg": 1}',
    `text ${svg("")}`,
  ]);
  refused("malformed", [
    '<svg xmlns="http://www.w3.org/2000/svg">',
    svg("<g>"),
    svg("<g></path>"),
    svg("</g>"),
    svg("") + svg(""),
    `${svg("")}<script>alert(1)</script>`,
    `${svg("")}text`,
    svg("<path d=1/>"),
    svg("<path d/>"),
    svg('<path id="a" id="b"/>'),
    svg('<path id="a"d="b"/>'),
    svg('<path id="<script>"/>'),
    svg("<text>1 < 2</text>"),
    svg("<text>a & b</text>"),
    svg("<text>&#0;</text>"),
    svg("<text>&#xD800;</text>"),
    svg("<text>&#x110000;</text>"),
    svg("<text>\u0000</text>"),
    svg("<!-- a -- b -->"),
    svg("<!-- offen"),
    svg("<text><![CDATA[offen</text>"),
    svg("<g>".repeat(300) + "</g>".repeat(300)),
  ]);
});

it("refuses copies of copies, which grow without limit", () => {
  refused("nested_use", [
    svg('<g id="a"><path/></g><g id="b"><use href="#a"/><use href="#a"/></g><use href="#b"/>'),
    svg('<g id="a"><use href="#a"/></g>'),
    svg('<path id="a"/><use id="b" href="#a"/><use href="#b"/>'),
  ]);
});

const levels = (
  element: (level: number, inner: string) => string,
  user: (level: number) => string,
) =>
  Array.from({ length: 8 }, (_, level) =>
    element(level, level === 0 ? "<path/>" : user(level - 1).repeat(10)),
  ).join("") + user(7);

it("refuses pictures that grow through other references", () => {
  const mask = (level: number, inner: string) => `<mask id="m${level}">${inner}</mask>`;
  refused("too_complex", [
    svg(levels(mask, (level) => `<rect mask="url(#m${level})"/>`)),
    svg(levels(mask, (level) => `<rect style="opacity:1;mask:url('#m${level}')"/>`)),
    svg(
      levels(
        (level, inner) => `<clipPath id="c${level}">${inner}</clipPath>`,
        (level) => `<rect clip-path="url(#c${level})"/>`,
      ),
    ),
    svg(
      levels(
        (level, inner) => `<pattern id="p${level}">${inner}</pattern>`,
        (level) => `<rect fill="url(#p${level})"/>`,
      ),
    ),
    // The same, with the references in a style element
    svg(
      levels(
        (level, inner) =>
          `<style>/* } */.x, .c${level} {mask : url("#m${level}")}</style>${mask(level, inner)}`,
        (level) => `<rect class="a c${level}"/>`,
      ),
    ),
    // A fill is handed down to everything inside, also through a copy.
    svg(
      `<pattern id="p">${"<path/>".repeat(500)}</pattern><g id="g">${"<path/>".repeat(500)}</g><use href="#g" fill="url(#p)"/>`,
    ),
    svg(`<g id="g">${"<path/>".repeat(500)}</g>${'<use href="#g"/>'.repeat(500)}`),
    svg(`<text id="t">${"x".repeat(50_000)}</text>${'<use href="#t"/>'.repeat(500)}`),
    svg(`<filter id="f">${"<feGaussianBlur/>".repeat(20)}</filter><path filter="url(#f)"/>`),
    svg('<mask id="a"><path mask="url(#a)"/></mask><path mask="url(#a)"/>'),
    svg('<mask id="a"><path/></mask><mask id="a"><path mask="url(#a)"/></mask>'),
  ]);
  // Encoded names would hide which part is meant.
  refused("reference", [
    svg('<g id="a"/><use href="#%61"/>'),
    svg('<g id="a"/><path mask="url(#%61)"/>'),
  ]);
  refused("element", [svg('<marker id="a"/>'), svg("<filter><feMorphology/></filter>")]);
});

it("refuses a style element if it is unclear which part refers to what", () => {
  refused("style", [
    svg('<mask id="m"/><style>*{mask:url(#m)}</style>'),
    svg('<mask id="m"/><style>g .a{mask:url(#m)}</style>'),
    svg('<mask id="m"/><style>.a{.b{mask:url(#m)}}</style>'),
    svg('<mask id="m"/><style>.a{x:"}*{mask:url(#m)}</style>'),
    svg('<mask id="m"/><style>*{x:y;/*}.z{*/mask:url(#m)}</style>'),
  ]);
});

it("keeps room for what drawing programs nest", () => {
  const clips = Array.from(
    { length: 30 },
    (_, index) =>
      `<path id="p${index}" d="M0 0h9v9z"/><clipPath id="c${index}"><use href="#p${index}"/></clipPath><g clip-path="url(#c${index})"><g clip-path="url(#c0)">${'<path class="a" d="M0 0h9v9z"/>'.repeat(30)}</g></g>`,
  ).join("");
  const shadow =
    '<filter id="s"><feFlood/><feOffset/><feGaussianBlur stdDeviation="2"/><feBlend/></filter>';
  const gradient = '<linearGradient id="v"><stop/><stop offset="1"/></linearGradient>';
  const style = "<style>.a,.b{fill:url(#v);clip-path:url(#c1)}</style>";
  const fade = '<mask id="m"><rect fill="url(#v)"/></mask><g mask="url(#m)" filter="url(#s)"/>';
  expect(check(svg(style + gradient + shadow + clips + fade))).toBeNull();
});

it("refuses other encodings and too many bytes", () => {
  expect(checkSvg(new Uint8Array([0xff, 0xfe, 0x3c, 0x00]))?.reason).toBe("encoding");
  expect(checkSvg(new Uint8Array(Buffer.from(svg("<text>ü</text>"), "latin1")))?.reason).toBe(
    "encoding",
  );
  expect(checkSvg(new Uint8Array(maxLogoBytes + 1))?.reason).toBe("too_large");
  const filled = svg(`<path d="${"M0 0".repeat(60_000)}"/>`).slice(0, maxLogoBytes);
  expect(check(filled)?.reason).toBe("malformed");
});

it("stays fast on hostile input of the full size", () => {
  const fill = (piece: string) => piece.repeat(Math.floor((maxLogoBytes - 300) / piece.length));
  const started = performance.now();
  for (const text of [
    svg(`<path d="${fill("a")}"/>`),
    svg(`<path d="${fill("(")}"/>`),
    svg(`<path d="${fill(" ")}"/>`),
    svg(`<style>${fill("url(")}</style>`),
    svg(fill("<!--")),
    svg(fill("<g ")),
    svg(`<path ${fill("a ")}/>`),
    svg(fill("&")),
  ])
    check(text);
  expect(performance.now() - started).toBeLessThan(2000);
});
