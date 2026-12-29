/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description:
 * A rail row's status, `Teaching…`, for what its paper or source is doing
 * beyond the chat (v10.31.0): each card's word in that card's colour, with a
 * light running through it, several taking turns (`ui/TurningWords`). The
 * tooltip names them all. What there is to say is `activity.ts`'s.
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import TurningWords from '../ui/TurningWords'
import type { Activity } from './activity'

/**
 * The status, or nothing when there's nothing going on.
 *
 * @param props Component props.
 * @param props.activities What's going on, in order.
 * @param props.label Whose status it is, for screen readers.
 * @returns The status.
 */
export default function ActivityStatus({
  activities,
  label,
}: {
  activities: Activity[]
  label: string
}) {
  if (activities.length === 0) return null
  const all = activities.map((activity) => activity.detail).join(' · ')
  return (
    <span className="rail-status" role="status" aria-label={`${label}: ${all}`} title={all}>
      <TurningWords
        words={activities.map(({ id, word, ink }) => ({ id, word: `${word}…`, ink }))}
      />
    </span>
  )
}
