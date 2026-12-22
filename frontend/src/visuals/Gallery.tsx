/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The kit's preview page, opened at `#visuals` (`main.tsx` mounts it in
 * place of the app): the hand-written widgets side by side, with a theme
 * switch, so the look can be judged before any widget is generated or any
 * lesson shows one.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { setTheme, useTheme } from '../ui/theme'
import Widget from './Widget'
import { gradientDescent } from './widgets/gradientDescent'
import { linearMap } from './widgets/linearMap'

/** The widgets on show. */
const WIDGETS = [gradientDescent, linearMap]

/**
 * Render the gallery.
 *
 * @returns The page.
 */
export default function Gallery() {
  const theme = useTheme()
  return (
    <main className="vis-gallery">
      <header className="vis-gallery-head">
        <h1>Interactive visuals: the kit</h1>
        <button
          type="button"
          className="vis-try-button"
          onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
        >
          {theme === 'light' ? 'Dark theme' : 'Light theme'}
        </button>
      </header>
      <p className="vis-gallery-lede">
        Two hand-written widgets in the kit’s fixed template. Every widget the tutor makes later
        will take this same shape.
      </p>
      {WIDGETS.map((spec) => (
        <Widget key={spec.title} spec={spec} />
      ))}
    </main>
  )
}
