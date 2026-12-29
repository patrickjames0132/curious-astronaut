/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova at the bench, large, while Skylab has nothing open, and the way to ask
 * there (Patrick, 2026-12-28: with the floating astronaut in the corner too,
 * there were two of Nova). Clicked, Nova's panel opens; the astronaut is back
 * in its corner once a note or notebook is open.
 *
 * It stands in for the astronaut (`assistant/AssistantLauncher`) wherever that
 * is looked for: the floating chat pops out of it and shrinks back into it
 * (`launcherBox`), and the tour points at it.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useLayoutEffect, useRef } from 'react'
import { noteLauncherBox, takeLauncherArrival } from '../assistant/launcherBox'

/**
 * The picture as a button that opens Nova.
 *
 * @param props Component props.
 * @param props.onAsk Open Nova.
 * @param props.thinking Whether Nova is still answering somewhere.
 * @returns The button.
 */
function AskButton({ onAsk, thinking }: { onAsk: () => void; thinking: boolean }) {
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const here = button.current
    // A chat dragged and closed sends the astronaut to where it was left;
    // this one stays put, and the astronaut shouldn't turn up there later.
    takeLauncherArrival()
    return () => {
      if (here) noteLauncherBox(here)
    }
  }, [])
  return (
    <button
      ref={button}
      type="button"
      className={`skylab-nova-ask${thinking ? ' thinking' : ''}`}
      data-tour="assistant-btn"
      onClick={onAsk}
      title={thinking ? 'Nova is thinking… — click to open' : 'Ask Nova'}
      aria-label={thinking ? 'Open Nova (thinking)' : 'Open Nova'}
    >
      <img className="skylab-nova" src="/nova-skylab.webp" alt="" draggable={false} />
    </button>
  )
}

/**
 * Render Nova at the bench.
 *
 * @param props Component props.
 * @param props.onAsk Open Nova; absent while Nova is open already, or isn't
 *        set up, when this is only a picture.
 * @param props.thinking Whether Nova is still answering somewhere.
 * @returns The picture, clickable or not.
 */
export default function SkylabNova({
  onAsk,
  thinking = false,
}: {
  onAsk?: () => void
  thinking?: boolean
}) {
  return onAsk ? (
    <AskButton onAsk={onAsk} thinking={thinking} />
  ) : (
    <img className="skylab-nova" src="/nova-skylab.webp" alt="" />
  )
}
