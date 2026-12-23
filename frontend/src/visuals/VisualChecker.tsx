/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where every visual Nova writes is checked (v9.109.0), mounted once for
 * the whole page (`main.tsx`): one hidden sandboxed frame per attempt being
 * checked, whichever job it belongs to (`jobs.ts`), reporting the verdict
 * back to the job. So an attempt is checked while the reader is in another
 * lesson, another tool, or nowhere near it, and several at once.
 *
 * The frames sit in a strip one pixel tall at the window's corner, clipped
 * and transparent, rather than off-screen or `display: none`: a browser
 * stops laying out and animating a frame it considers out of view, and the
 * checks measure the drawing.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import SandboxedWidget from './SandboxedWidget'
import { checked, useChecking } from './jobs'
import './visuals.css'

/**
 * Check every attempt being checked.
 *
 * @returns The hidden frames.
 */
export default function VisualChecker() {
  const attempts = useChecking()
  if (!attempts.length) return null
  return (
    <div className="vis-checker" aria-hidden="true">
      {attempts.map(({ key, source }) => (
        <SandboxedWidget
          key={key}
          source={source}
          title="A visual being checked"
          onShown={() => checked(key, source, null)}
          onProblems={(problems) => checked(key, source, problems)}
        />
      ))}
    </div>
  )
}
