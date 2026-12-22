/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The sandboxed frame's page (v9.107.0, `visual.html`): where a visual the
 * tutor wrote runs. The app loads it in an `<iframe sandbox="allow-scripts">`
 * (no same-origin, so no reach into the app, its storage or its cookies) and
 * the server sends it with a content-security policy that allows only its
 * own bundle and no network at all.
 *
 * It waits for the app's `render` message, compiles the module
 * (`compileVisual`) and draws it hidden. Then it checks it (`audit`), presses
 * every Try this button and checks again after each, and draws it afresh,
 * so the reader starts from its opening state. Only then is it shown; any
 * finding, compile error, or error thrown while drawing or in a handler
 * (an error boundary and the window's error events) is reported instead,
 * so the app can ask the tutor to repair it. An error after it is shown,
 * mid-play, is reported the same way. It also reports its height, so the app
 * can size the frame to fit.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import {
  Component,
  StrictMode,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import '../../index.css'
import { compileVisual } from '../compile'
import { audit } from './audit'
import { CHANNEL, isKitMessage, type FromFrame, type ToFrame, type Unchanneled } from './protocol'
import './frame.css'

/** How long a pressed button is given to settle before the next check. */
const SETTLE_MS = 60

/**
 * Tell the app something. The frame's origin is opaque, so the app checks
 * the sender's window rather than an origin; nothing secret is ever sent.
 *
 * @param message The message, without its channel.
 */
function tell(message: Unchanneled<FromFrame>): void {
  window.parent.postMessage({ channel: CHANNEL, ...message }, '*')
}

/**
 * Wait for the page to settle.
 *
 * @returns A promise that resolves shortly.
 */
function settle(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, SETTLE_MS))
}

/** Reports a visual that throws while it draws, and shows nothing. */
class Guard extends Component<
  { children: ReactNode; onError: (problem: string) => void },
  { failed: boolean }
> {
  state = { failed: false }

  /**
   * Switch to the failed state.
   *
   * @returns The new state.
   */
  static getDerivedStateFromError() {
    return { failed: true }
  }

  /**
   * Report the error.
   *
   * @param error What it threw.
   */
  componentDidCatch(error: unknown) {
    this.props.onError(
      `It threw while drawing: ${error instanceof Error ? error.message : String(error)}`,
    )
  }

  /**
   * Render the visual, or nothing once it has failed.
   *
   * @returns The children, or null.
   */
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** The visual on the page: its component, a key to draw it afresh, and whether it passed. */
type Drawn = { component: ComponentType; serial: number; passed: boolean }

/**
 * The frame's app: wait for a visual, check it, then show it or report it.
 *
 * @returns The visual, or nothing.
 */
function Frame() {
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  const root = useRef<HTMLDivElement>(null)
  // One report per visual: the first thing wrong stops it.
  const reported = useRef(false)
  const serial = useRef(0)

  const fail = useCallback((problems: string[]) => {
    if (reported.current) return
    reported.current = true
    setDrawn(null)
    tell({ type: 'problems', problems })
  }, [])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || !isKitMessage(event.data)) return
      const message = event.data as ToFrame
      document.documentElement.dataset.theme = message.theme
      if (message.type !== 'render') return
      reported.current = false
      setDrawn(null)
      const built = compileVisual(message.source)
      if ('problem' in built) return fail([built.problem])
      serial.current += 1
      setDrawn({ component: built.component, serial: serial.current, passed: false })
    }
    // Errors a boundary can't see: in handlers, timers and promises.
    const onError = (event: ErrorEvent) => fail([`It threw: ${event.message}`])
    const onRejection = (event: PromiseRejectionEvent) =>
      fail([
        `It threw: ${event.reason instanceof Error ? event.reason.message : String(event.reason)}`,
      ])
    window.addEventListener('message', onMessage)
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    tell({ type: 'ready' })
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [fail])

  // Check a newly drawn visual, press its Try this buttons, then show it fresh.
  useEffect(() => {
    if (!drawn || drawn.passed) return
    let cancelled = false
    const check = async () => {
      await settle()
      const page = root.current
      if (cancelled || !page || reported.current) return
      let found = audit(page)
      const buttons = [...page.querySelectorAll<HTMLButtonElement>('.vis-try button')]
      for (const [index, button] of buttons.entries()) {
        if (found.length || reported.current) break
        button.click()
        await settle()
        if (cancelled) return
        found = audit(page).map(
          (problem) => `After Try this “${buttons[index].textContent}”: ${problem}`,
        )
      }
      if (cancelled || reported.current) return
      if (found.length) return fail(found)
      serial.current += 1
      setDrawn({ component: drawn.component, serial: serial.current, passed: true })
      tell({ type: 'shown' })
    }
    void check()
    return () => {
      cancelled = true
    }
  }, [drawn, fail])

  // The app sizes the frame to its content: the body's own height, since
  // the document's scroll height never drops below the frame's, so a
  // shorter version after a taller one would leave the gap (v9.108.0).
  useEffect(() => {
    const observer = new ResizeObserver(() =>
      tell({ type: 'height', height: Math.ceil(document.body.getBoundingClientRect().height) }),
    )
    observer.observe(document.body)
    return () => observer.disconnect()
  }, [])

  if (!drawn) return null
  const Drawing = drawn.component
  return (
    <div ref={root} style={{ visibility: drawn.passed ? 'visible' : 'hidden' }}>
      <Guard key={drawn.serial} onError={(problem) => fail([problem])}>
        <Drawing />
      </Guard>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Frame />
  </StrictMode>,
)
