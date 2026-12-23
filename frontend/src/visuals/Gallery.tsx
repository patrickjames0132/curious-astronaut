/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The kit's preview page, opened at `#visuals` (`main.tsx` mounts it in
 * place of the app): the hand-written widgets side by side, with a theme
 * switch, so the look can be judged before any lesson shows one. Since
 * v9.107.0 a box at the top asks the tutor for a visual on any concept, in the
 * free-form format, run in its sandbox (`TutorWidget`), newest first; then
 * the format's hand-written examples (an MDP and a convolution), which are
 * the tutor's worked examples; then the earlier template's two widgets.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useState } from 'react'
import { setTheme, useTheme } from '../ui/theme'
import Convolution from './examples/Convolution'
import MarkovDecision from './examples/MarkovDecision'
import TutorWidget from './TutorWidget'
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
  const [draft, setDraft] = useState('')
  const [asked, setAsked] = useState<{ concept: string; serial: number }[]>([])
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
        Ask Nova for a visual on any concept: it writes one in the free-form format, drawn however
        the concept needs, and it runs here in a sandbox. Below: the two hand-written visuals it
        learns from, then the earlier template’s two widgets.
      </p>
      <form
        className="vis-ask"
        onSubmit={(event) => {
          event.preventDefault()
          const concept = draft.trim()
          if (!concept) return
          setAsked((list) => [{ concept, serial: Date.now() }, ...list])
          setDraft('')
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="A concept to show, e.g. momentum in gradient descent"
          aria-label="A concept for Nova to show"
        />
        <button type="submit" className="vis-pill vis-play" disabled={!draft.trim()}>
          Ask Nova
        </button>
      </form>
      {asked.map(({ concept, serial }) => (
        <TutorWidget key={serial} visualKey={`gallery:${serial}`} concept={concept} />
      ))}
      <h2 className="vis-gallery-section">Free-form: the examples Nova learns from</h2>
      <MarkovDecision />
      <Convolution />
      <h2 className="vis-gallery-section">The earlier template: everything on a plot</h2>
      {WIDGETS.map((spec) => (
        <Widget key={spec.title} spec={spec} />
      ))}
    </main>
  )
}
