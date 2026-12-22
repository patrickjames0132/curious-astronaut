/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A tutor-written widget, run in its sandbox (v9.107.0). The frame
 * (`frame/main.tsx`, served as `visual.html`) is an `<iframe sandbox=
 * "allow-scripts">`: scripts and nothing else, no same-origin, so the
 * widget's code can't reach the app, its storage or its cookies, and the
 * server's content-security policy shuts the network. This hands the frame
 * the source and the theme, follows theme switches, sizes the frame to what
 * it reports, and passes on whether the widget showed or what was wrong.
 * Messages are believed only from this frame's own window.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useRef, useState } from 'react'
import { useTheme } from '../ui/theme'
import {
  CHANNEL,
  FRAME_URL,
  isKitMessage,
  type FromFrame,
  type ToFrame,
  type Unchanneled,
} from './frame/protocol'

/** The frame's height before it reports its own. */
const START_HEIGHT = 520
/**
 * How long the frame has to compile, check and show a visual before it
 * counts as failed: a visual stuck in an endless loop never answers.
 */
export const VERDICT_MS = 20000

/**
 * Render a widget in its sandbox.
 *
 * @param props Component props.
 * @param props.source The widget's code, as the tutor wrote it.
 * @param props.title What the frame is, for assistive tech.
 * @param props.onShown The widget passed the gate and is on screen.
 * @param props.onProblems The widget failed: what was wrong, in words.
 * @returns The frame.
 */
export default function SandboxedWidget({
  source,
  title,
  onShown,
  onProblems,
}: {
  source: string
  title: string
  onShown?: () => void
  onProblems: (problems: string[]) => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [height, setHeight] = useState(START_HEIGHT)
  const theme = useTheme()
  // The latest callbacks, so the listener needn't be re-bound for them.
  const handlers = useRef({ onShown, onProblems })
  handlers.current = { onShown, onProblems }
  const watchdog = useRef<number | undefined>(undefined)

  /**
   * Send the frame a message.
   *
   * @param message The message, without its channel.
   * @returns Nothing; the frame answers by message, if at all.
   */
  const send = (message: Unchanneled<ToFrame>) =>
    frame.current?.contentWindow?.postMessage({ channel: CHANNEL, ...message }, '*')

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || !isKitMessage(event.data)) return
      const message = event.data as FromFrame
      if (message.type === 'ready') setReady(true)
      else if (message.type === 'height') setHeight(Math.max(120, message.height))
      else if (message.type === 'shown') {
        window.clearTimeout(watchdog.current)
        handlers.current.onShown?.()
      } else if (message.type === 'problems') {
        window.clearTimeout(watchdog.current)
        handlers.current.onProblems(message.problems)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // A new source, once the frame is listening, with a deadline for its verdict.
  useEffect(() => {
    if (!ready) return
    send({ type: 'render', source, theme })
    watchdog.current = window.setTimeout(
      () =>
        handlers.current.onProblems([
          `It didn’t finish drawing within ${VERDICT_MS / 1000} seconds: look for a loop that never ends.`,
        ]),
      VERDICT_MS,
    )
    return () => window.clearTimeout(watchdog.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the theme follows below
  }, [ready, source])
  useEffect(() => {
    if (ready) send({ type: 'theme', theme })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a theme switch only
  }, [theme])

  return (
    <iframe
      ref={frame}
      className="vis-sandbox"
      title={title}
      src={FRAME_URL}
      sandbox="allow-scripts"
      style={{ height }}
    />
  )
}
