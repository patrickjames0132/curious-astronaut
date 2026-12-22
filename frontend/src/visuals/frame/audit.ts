/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What the sandbox checks in a drawn visual (v9.107.0), from the page it
 * rendered, so every visual keeps the house's structure and look:
 *
 * - the parts: only the kit's, in its order, all present and filled (title,
 *   intro, a picture in the stage, legend, readout, controls that say what
 *   they change, two or more Try this);
 * - the type: every label in the picture takes one of the type scale's
 *   classes, and nothing sets a font, size or weight of its own;
 * - the palette: colours only from the house's variables (roles, neutrals,
 *   tints mixed from them), never hex, rgb, hsl or a named colour;
 * - the numbers: nothing showing NaN or undefined;
 * - the math: none that fails to parse, and no TeX that lost its backslashes on the way through a plain
 *   JS string ("\\frac" written "\frac" arrives as a form feed and "rac");
 * - the layout: no label spilling out of the stage.
 *
 * Each finding is a sentence the tutor can act on; the frame sends them back
 * for a repair.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** The most findings sent back at once. */
const MOST = 12
/** The card's parts, in their order. */
const PARTS = [
  ['vis-title', 'the title'],
  ['vis-intro', 'the intro'],
  ['vis-stage', '<Stage>'],
  ['vis-legend', '<Legend>'],
  ['vis-readout', '<Readout>'],
  ['vis-controls', '<Controls>'],
  ['vis-try', '<TryThis>'],
] as const
/** The type scale: the classes a label in the picture may take. */
export const TYPE_SCALE = ['vis-name', 'vis-label', 'vis-number', 'vis-note', 'vis-small']
/** Colour values allowed outright; anything else must be built from the house's variables. */
const PLAIN = /^(none|transparent|currentcolor|inherit)$/i
/** Colours written out rather than taken from the house. */
const OUTSIDE = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i
/** The attributes and style properties that colour an SVG shape. */
const COLOUR_ATTRIBUTES = ['fill', 'stroke', 'color', 'stop-color', 'flood-color', 'lighting-color']
const COLOUR_STYLE =
  /(?:^|;)\s*(fill|stroke|color|stop-color|flood-color|background(?:-color)?)\s*:\s*([^;]+)/gi
/** Type set on an element rather than by the scale. */
const TYPE_ATTRIBUTES = ['font-size', 'font-family', 'font-weight', 'font']
const TYPE_STYLE = /(?:^|;)\s*(font-size|font-family|font-weight|font)\s*:/i

/**
 * Whether a colour value comes from the house: a variable, a tint mixed
 * from variables, or one of the plain values.
 *
 * @param value The colour, as written.
 * @returns It is allowed.
 */
export function houseColour(value: string): boolean {
  const trimmed = value.trim()
  if (PLAIN.test(trimmed) || /^url\(/i.test(trimmed)) return true
  if (OUTSIDE.test(trimmed)) return false
  // What is left once the variables are taken out must be nothing but a mix.
  const bare = trimmed
    .replace(/var\(--[\w-]+\)/g, '')
    .replace(/color-mix\(|in srgb|in oklab|[\d.]+%|transparent|[,()\s]/gi, '')
  return trimmed.includes('var(--') && bare === ''
}
/**
 * TeX commands that show up bare when a plain JS string ate their
 * backslash, or the control characters left when it read "\\f", "\\t",
 * "\\n", "\\b", "\\v" or "\\r" as an escape.
 */
const LOST_BACKSLASH =
  /(?:^|[^\\a-zA-Z])(mathrm|mathbf|mathcal|operatorname|frac|sqrt|cdot|sum|prod|int|alpha|beta|gamma|delta|epsilon|theta|lambda|sigma|infty|leq|geq|approx|propto|times|left|right|text)(?![a-zA-Z])|[\f\t\n\v\b\r]/
/** Words set as words in TeX, which may say "sum" or "left" freely. */
const TEX_WORDS = /\\(?:text|textbf|textit|mathrm|operatorname)\{[^}]*\}/g
/** A label may overhang the stage by this many pixels before it counts. */
const SLACK = 2

/**
 * A short quote of some text, for a finding.
 *
 * @param text The text.
 * @returns It, trimmed and cut to 60 characters.
 */
function quote(text: string): string {
  const trimmed = text.replace(/\s+/g, ' ').trim()
  return `“${trimmed.length > 60 ? trimmed.slice(0, 59) + '…' : trimmed}”`
}

/**
 * Check a rendered visual.
 *
 * @param root Where the visual rendered.
 * @returns What is wrong, in sentences; empty when it passes.
 */
export function audit(root: ParentNode): string[] {
  const cards = root.querySelectorAll('.vis-widget')
  if (!cards.length) return ['It must render inside <Visual> from "house".']
  const found: string[] = []
  if (cards.length > 1) found.push('Render one <Visual>, not several.')
  const card = cards[0]
  const text = (selector: string) => card.querySelector(selector)?.textContent?.trim() ?? ''

  // The parts: the kit's only, in its order.
  let reached = -1
  for (const child of card.children) {
    const place = PARTS.findIndex(([name]) => child.classList.contains(name))
    if (place < 0) {
      found.push(
        `Only the kit's parts go in <Visual>; a <${child.tagName.toLowerCase()}> was found. Draw extra pictures inside the <Stage>.`,
      )
      continue
    }
    if (place < reached)
      found.push(
        `${PARTS[place][1]} must come before ${PARTS[reached][1]}: the order is Stage, Legend, Readout, Controls, TryThis.`,
      )
    reached = Math.max(reached, place)
  }

  if (!text('.vis-title')) found.push('<Visual> needs a title: what the picture shows, as a claim.')
  if (!text('.vis-intro'))
    found.push('<Visual> needs an intro: what the picture is and what to do.')
  const stage = card.querySelector('.vis-stage svg')
  if (!stage) found.push('Draw the picture inside a <Stage>.')
  else if (
    stage.querySelectorAll('circle, rect, path, line, polygon, polyline, ellipse, text').length < 3
  )
    found.push('The <Stage> is nearly empty: draw the picture in it.')
  if (!card.querySelector('.vis-legend li'))
    found.push('Add a <Legend> naming what each colour means.')
  if (!text('.vis-readout')) found.push('Add a <Readout> saying what the picture shows right now.')
  const rows = card.querySelectorAll('.vis-control')
  if (!rows.length) found.push('Give the reader at least one control inside <Controls>.')
  for (const row of rows) {
    if (!row.querySelector('.vis-explains')?.textContent?.trim())
      found.push(
        `The control ${quote(row.querySelector('.vis-control-label')?.textContent ?? '')} needs explains: what it changes.`,
      )
  }
  if (card.querySelectorAll('.vis-try button').length < 2)
    found.push('Add <TryThis> with at least two experiments.')

  // Broken numbers: NaN anywhere; undefined where only values go.
  const nan = /\bNaN\b/.exec(card.textContent ?? '')
  if (nan) {
    const where = [...card.querySelectorAll('*')].find(
      (element) => element.children.length === 0 && /\bNaN\b/.test(element.textContent ?? ''),
    )
    found.push(
      `It shows NaN in ${quote(where?.textContent ?? nan.input.slice(nan.index - 30, nan.index + 30))}.`,
    )
  }
  for (const element of card.querySelectorAll('.vis-stage svg text, .vis-control-value')) {
    if (/\bundefined\b/.test(element.textContent ?? ''))
      found.push(`It shows undefined in ${quote(element.textContent ?? '')}.`)
  }
  for (const element of stage?.querySelectorAll('*') ?? []) {
    for (const attribute of element.attributes) {
      if (/\b(NaN|undefined)\b/.test(attribute.value)) {
        found.push(
          `A <${element.tagName.toLowerCase()}> in the stage has ${attribute.name}=${quote(attribute.value)}.`,
        )
        break
      }
    }
  }

  // Math whose backslashes a JS string swallowed, or that doesn't parse.
  const formulas = [
    ...[...card.querySelectorAll('annotation[encoding="application/x-tex"]')].map((tex) => ({
      tex: tex.textContent ?? '',
      error: '',
    })),
    ...[...card.querySelectorAll('.katex-error')].map((failed) => ({
      tex: failed.textContent ?? '',
      error: (failed.getAttribute('title') ?? '').replace(/^ParseError: KaTeX parse error: /, ''),
    })),
  ]
  for (const { tex, error } of formulas) {
    if (LOST_BACKSLASH.test(tex.replace(TEX_WORDS, '')))
      found.push(
        `The math ${quote(tex)} lost its backslashes: a plain JS string reads "\\f", "\\t", "\\n" as escapes and drops the rest. Write TeX in String.raw\`…\` or double every backslash ("\\\\frac").`,
      )
    else if (error) found.push(`The math ${quote(tex)} doesn't parse: ${error.split(' at ')[0]}.`)
  }

  // The type scale and the palette.
  for (const element of stage?.querySelectorAll('*') ?? []) {
    const tag = element.tagName.toLowerCase()
    if (tag === 'text' && !TYPE_SCALE.some((name) => element.classList.contains(name)))
      found.push(
        `The label ${quote(element.textContent ?? '')} needs a type class: ${TYPE_SCALE.join(', ')}.`,
      )
    const style = element.getAttribute('style') ?? ''
    if (TYPE_ATTRIBUTES.some((name) => element.hasAttribute(name)) || TYPE_STYLE.test(style))
      found.push(
        `A <${tag}> sets its own font, size or weight${tag === 'text' ? ` (${quote(element.textContent ?? '')})` : ''}: use the type classes only.`,
      )
    const colours = [
      ...COLOUR_ATTRIBUTES.flatMap((name) => {
        const value = element.getAttribute(name)
        return value === null ? [] : [value]
      }),
      ...[...style.matchAll(COLOUR_STYLE)].map((match) => match[2]),
    ]
    const stray = colours.find((value) => !houseColour(value))
    if (stray)
      found.push(
        `A <${tag}> is coloured ${quote(stray)}: use the house colours, var(--vis-input) and the rest, or a color-mix of them.`,
      )
  }

  // Labels spilling out of the stage.
  if (stage) {
    const box = stage.getBoundingClientRect()
    if (box.width > 0)
      for (const label of stage.querySelectorAll('text')) {
        const edge = label.getBoundingClientRect()
        if (!edge.width) continue
        if (
          edge.left < box.left - SLACK ||
          edge.right > box.right + SLACK ||
          edge.top < box.top - SLACK ||
          edge.bottom > box.bottom + SLACK
        )
          found.push(`The label ${quote(label.textContent ?? '')} falls outside the stage.`)
      }
  }
  return [...new Set(found)].slice(0, MOST)
}
