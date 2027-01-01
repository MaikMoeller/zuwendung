const words = (text: string) => new Set(text.split(/\s+/).filter(Boolean));

export const svgNamespace = "http://www.w3.org/2000/svg";
export const xlinkNamespace = "http://www.w3.org/1999/xlink";

/**
 * Everything a still picture needs. Scripts, links, animation, embedded pages and embedded
 * pictures are missing on purpose, and so is every name with a prefix.
 */
export const allowedElements = words(`
  svg g defs symbol use title desc style
  path rect circle ellipse line polyline polygon text tspan textPath
  linearGradient radialGradient stop clipPath mask pattern marker
  filter feBlend feColorMatrix feComponentTransfer feComposite feDropShadow feFlood
  feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feMorphology feOffset
`);

export const allowedAttributes = words(`
  id class style lang role version baseProfile focusable type media
  xml:space xml:lang href xlink:href
  x y x1 x2 y1 y2 cx cy r rx ry fx fy fr dx dy d points width height pathLength offset
  viewBox preserveAspectRatio transform gradientTransform patternTransform
  gradientUnits spreadMethod patternUnits patternContentUnits clipPathUnits
  maskUnits maskContentUnits filterUnits primitiveUnits
  markerUnits markerWidth markerHeight refX refY orient
  rotate textLength lengthAdjust startOffset method spacing side
  in in2 result mode operator k1 k2 k3 k4 values stdDeviation radius tableValues slope
  intercept amplitude exponent edgeMode
  color color-interpolation color-interpolation-filters color-rendering display visibility
  opacity overflow clip clip-path clip-rule mask mask-type filter isolation mix-blend-mode
  fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap
  stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset vector-effect
  paint-order stop-color stop-opacity flood-color flood-opacity enable-background
  marker marker-start marker-mid marker-end image-rendering shape-rendering text-rendering
  font-family font-size font-size-adjust font-stretch font-style font-variant font-weight
  font-kerning letter-spacing word-spacing text-anchor text-decoration white-space
  dominant-baseline alignment-baseline baseline-shift direction unicode-bidi writing-mode
  aria-hidden aria-label aria-labelledby aria-describedby
`);

/** Text for people, in which brackets mean nothing. */
export const isLabel = (name: string) => name === "aria-label" || /^data-[a-z-]+$/.test(name);

/** Functions in styles and attributes. `url` only passes with a fragment of the same file. */
export const allowedFunctions = words(`
  url rgb rgba hsl hsla matrix translate translatex translatey scale scalex scaley
  rotate skewx skewy
`);
