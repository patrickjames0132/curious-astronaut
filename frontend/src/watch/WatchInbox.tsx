/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Nova keeps watch's inbox panel (stage 1, v10.10.0): what Sentinel found
 * around the explorations opened recently, grouped by exploration, newest
 * first, each finding with why it matters (or its summary, when no model
 * picked it), the reader's papers it's tied to, and a way to open it in its
 * exploration or dismiss it; Check now starts a check and shows its
 * progress. Only the body: `WatchModal` gives it its shell and header.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { WatchItem } from '../api'
import { publishedOn } from '../frontier/window'
import WorkingDots from '../ui/WorkingDots'
import '../ui/workingRing.css'
import { agoText, untilText } from './ago'
import { requestFindingOpen } from './openFinding'
import { checkNow, clearInbox, dismiss, markRead, stopCheck, useWatch } from './useWatch'
import './watch.css'

/**
 * The findings, by exploration, in the order each exploration first comes.
 *
 * @param items The findings, newest first.
 * @returns ``[name, id, items]`` per exploration.
 */
function grouped(items: WatchItem[]): { id: string; name: string; items: WatchItem[] }[] {
  const groups = new Map<string, { id: string; name: string; items: WatchItem[] }>()
  for (const item of items) {
    const group = groups.get(item.exploration_id) ?? {
      id: item.exploration_id,
      name: item.exploration_name,
      items: [],
    }
    group.items.push(item)
    groups.set(item.exploration_id, group)
  }
  return [...groups.values()]
}

/**
 * How often the schedule checks, in words.
 *
 * @param days The period, in days.
 * @returns E.g. "every day", "every week".
 */
function scheduleWords(days: number): string {
  if (days === 1) return 'every day'
  if (days === 7) return 'every week'
  if (days === 14) return 'every two weeks'
  return `every ${days} days`
}

/**
 * One finding.
 *
 * @param props Component props.
 * @param props.item The finding.
 * @param props.onOpened Called after it asks to open (to close the panel).
 * @returns Its row.
 */
function Finding({ item, onOpened }: { item: WatchItem; onOpened: () => void }) {
  const paper = item.paper
  const facts = [
    publishedOn(paper.pub_date, paper.year ?? null),
    paper.venue,
    paper.relation === 'related' ? 'related, doesn’t cite yours' : null,
  ].filter(Boolean)
  const open = () => {
    if (!item.read) void markRead([item.id])
    requestFindingOpen({
      exploration: item.exploration_id,
      seed: paper.arxiv_id || paper.id,
      provider: paper.provider,
    })
    onOpened()
  }
  return (
    <li className={`watch-item${item.read ? '' : ' unread'}`}>
      {!item.read && <span className="watch-dot" aria-label="New" role="img" />}
      <div className="watch-item-body">
        <button
          type="button"
          className="watch-title"
          onClick={open}
          title="Open this paper in its exploration"
        >
          {paper.title || 'Untitled paper'}
        </button>
        <p className="watch-facts">{facts.join(' · ')}</p>
        {item.why ? (
          <p className="watch-why">{item.why}</p>
        ) : (
          (paper.tldr || paper.abstract) && (
            <p className="watch-summary">{paper.tldr || paper.abstract}</p>
          )
        )}
        <p className="watch-ties">
          {paper.relation === 'related' ? 'Found near ' : 'Cites '}
          {item.ties.join('; ')}
        </p>
      </div>
      <button
        type="button"
        className="watch-dismiss"
        aria-label={`Dismiss ${paper.title || 'this paper'}`}
        title="Dismiss: it won’t be found again for this exploration"
        onClick={() => void dismiss(item.id)}
      >
        ×
      </button>
    </li>
  )
}

/**
 * The inbox panel's body.
 *
 * @param props Component props.
 * @param props.onClose Close whatever shows it (after opening a finding).
 * @returns The panel.
 */
export default function WatchInbox({ onClose }: { onClose: () => void }) {
  const { inbox, error } = useWatch()
  const checking = inbox?.checking
  const running = Boolean(checking?.running)
  const groups = grouped(inbox?.items ?? [])
  const progress = checking?.current
    ? `Checking ${checking.current}, ${Math.min(checking.done + 1, checking.total)} of ${checking.total}`
    : 'Checking'
  return (
    <div className="watch-inbox" data-tour="watch-inbox">
      <div className="watch-head">
        <p className="watch-status">
          <span>
            {inbox?.last_checked
              ? `Last checked ${agoText(inbox.last_checked)}`
              : inbox
                ? 'Not checked yet'
                : 'Loading…'}
            {/* The schedule's next check (v10.14.0); nothing with it off. */}
            {inbox && !running && inbox.next_check !== null && (
              <span
                className="watch-next"
                title={`Sentinel checks on its own ${scheduleWords(inbox.every_days)} while the app runs (Settings → Sentinel)`}
              >
                {' · next check '}
                {untilText(inbox.next_check)}
              </span>
            )}
          </span>
          <span className="watch-head-actions">
            {inbox && inbox.unread > 0 && (
              <button type="button" className="watch-mark-all" onClick={() => void markRead()}>
                Mark all read
              </button>
            )}
            {inbox && inbox.items.length > 0 && (
              <button
                type="button"
                className="watch-mark-all"
                title="Dismiss every finding, as × does one: they won’t be found again"
                onClick={() => void clearInbox()}
              >
                Clear all
              </button>
            )}
          </span>
        </p>
        {running && checking?.stopping ? (
          <span
            className="watch-check watch-checking working-ring"
            role="status"
            aria-label="Stopping"
          >
            Stopping
            <WorkingDots />
          </span>
        ) : running ? (
          // Check now while it runs (Patrick, 2026-12-23): the same pill in
          // the working ring (ui/workingRing.css), saying Checking with the
          // app's animated dots, and Stop under the pointer. Both labels
          // share one grid cell, so hovering never changes its width (the
          // visuals' lesson, v10.5.1). Which exploration, and how far, is
          // its tooltip.
          <button
            type="button"
            className="watch-check watch-checking watch-stoppable working-ring"
            aria-label={`Stop: ${progress}`}
            title={`${progress}. Stop: the explorations already checked keep what was found`}
            onClick={() => void stopCheck()}
          >
            <span className="watch-working" aria-hidden="true">
              Checking
              <WorkingDots />
            </span>
            <span className="watch-stop" aria-hidden="true">
              <span className="watch-stop-glyph" />
              Stop
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="watch-check"
            onClick={() => void checkNow()}
            title="Look for new papers around every watched exploration now (provider calls, and a model call each)"
          >
            Check now
          </button>
        )}
      </div>
      {inbox && !inbox.sentinel_ready && (
        <p className="watch-note">
          No model is set up for Sentinel, so these are ranked without its picks and say no why.
          Settings → Sentinel.
        </p>
      )}
      {/* A check with nothing to watch ends at once; without this it looked
          like Check now did nothing (Patrick, 2026-12-23). */}
      {inbox && !running && checking?.nothing_to_watch && (
        <p className="watch-note" role="status">
          Nothing to watch yet. Sentinel watches the papers you’ve opened in explorations saved in
          the last {inbox.recent_days} {inbox.recent_days === 1 ? 'day' : 'days'}: open a paper in
          one, then Check now.
        </p>
      )}
      {(error || checking?.error) && <p className="watch-error">{checking?.error || error}</p>}
      {inbox &&
        (groups.length === 0 ? (
          !checking?.nothing_to_watch && (
            <p className="watch-empty">
              {inbox.last_checked
                ? 'Nothing new that matters yet. Sentinel looks again on Check now.'
                : 'Nothing yet. Check now has Sentinel look for new papers around the papers you’ve opened in your recent explorations.'}
            </p>
          )
        ) : (
          <div className="watch-groups">
            {groups.map((group) => (
              <section key={group.id} className="watch-group" aria-label={group.name}>
                <h3 className="watch-group-name">{group.name}</h3>
                <ol className="watch-list">
                  {group.items.map((item) => (
                    <Finding key={item.id} item={item} onOpened={onClose} />
                  ))}
                </ol>
              </section>
            ))}
          </div>
        ))}
    </div>
  )
}
