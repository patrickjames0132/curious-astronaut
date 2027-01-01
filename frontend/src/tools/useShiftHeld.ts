/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Whether Shift is held, for a control that does something else with it
 * (`BackPill`). Not while typing, where Shift is a capital letter.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'

/**
 * Follow the Shift key.
 *
 * @returns True while it is held.
 */
export function useShiftHeld(): boolean {
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key !== 'Shift') return
      const target = event.target
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || !!target.closest('input, textarea, select, .cm-editor'))
      if (!typing) setHeld(true)
    }
    const release = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setHeld(false)
    }
    // Let go while another window had the keyboard (a screenshot, a switch of
    // app), no key-up ever arrives.
    const blur = () => setHeld(false)
    const moved = (event: PointerEvent) => {
      if (!event.shiftKey) setHeld(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', blur)
    window.addEventListener('pointermove', moved)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', blur)
      window.removeEventListener('pointermove', moved)
    }
  }, [])
  return held
}
