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
