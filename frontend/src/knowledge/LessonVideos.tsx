/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A lesson's YouTube videos (v10.40.0), at its end: at most two, picked by the
 * tutor from what YouTube's search returned, each with its title, channel and
 * what it adds. Asked for when a finished lesson is on screen, so lessons
 * written in the background spend none of the day's searches. A section
 * asks first (v10.40.3, Patrick): a book has a hundred, and few have videos
 * of their own, so its search waits for “Find YouTube
 * Videos”. The thumbnail
 * plays the video in place, in YouTube's own player; the title opens it on
 * YouTube. No video fits: nothing shows.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchLessonVideos, type KnowledgeStep, type LessonVideo } from '../api'
import { useReadiness } from '../setup/readiness'
import YouTubeGlyph from '../ui/YouTubeGlyph'
import StepLine from './StepLine'

/** Where one lesson's search has got to. */
interface Search {
  /** What the tutor has done so far, oldest first. */
  steps: string[]
  /** Null for a section nobody has searched for yet. */
  videos?: LessonVideo[] | null
  error?: string
}

/** Every lesson asked about, by idea and course, outliving the panel: one
 *  closed and reopened while the tutor is still looking picks its steps up
 *  again rather than spending a second search. */
const searches = new Map<string, Search>()
const listeners = new Set<() => void>()

/**
 * Hear about every change to a search.
 *
 * @param listener Called on each.
 * @returns The unsubscribe function.
 */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Record where a search has got to.
 *
 * @param key The idea and its course.
 * @param change What's new.
 */
function update(key: string, change: Partial<Search>) {
  searches.set(key, { steps: [], ...searches.get(key), ...change })
  listeners.forEach((listener) => listener())
}

/**
 * Look for a lesson's videos.
 *
 * @param key The idea and its course.
 * @param props What they're chosen by.
 * @param keptOnly Only what was chosen before, never a search.
 */
function look(key: string, props: LessonVideosProps, keptOnly = false) {
  update(key, { steps: [], videos: undefined, error: undefined })
  fetchLessonVideos({ ...props, ...(keptOnly && { kept_only: true }) }, (step) =>
    update(key, { steps: [...(searches.get(key)?.steps ?? []), step] }),
  ).then(
    (videos) => update(key, { videos }),
    (error: Error) => update(key, { error: error.message }),
  )
}

/**
 * How long a video runs, as YouTube writes it.
 *
 * @param seconds Its length.
 * @returns "8:05", or "1:02:09" past an hour.
 */
function clock(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = String(seconds % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

/**
 * One video: its thumbnail, then the player once clicked.
 *
 * @param props Component props.
 * @param props.video The video.
 * @returns The card.
 */
function VideoCard({ video }: { video: LessonVideo }) {
  const [playing, setPlaying] = useState(false)
  return (
    <li className="lesson-video">
      <div className="lesson-video-frame">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            // YouTube refuses to play for a page that doesn't say where it is.
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <button
            type="button"
            aria-label={`Play ${video.title}`}
            title="Play it here"
            onClick={() => setPlaying(true)}
          >
            <img
              src={`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`}
              alt=""
              loading="lazy"
              draggable={false}
            />
            <span className="lesson-video-play" aria-hidden="true">
              ▶
            </span>
          </button>
        )}
      </div>
      <a
        className="lesson-video-title"
        href={`https://www.youtube.com/watch?v=${video.id}`}
        target="_blank"
        rel="noreferrer"
        title="Open it on YouTube"
      >
        {video.title}
      </a>
      <p className="lesson-video-meta">
        {[video.channel, video.seconds > 0 && clock(video.seconds), video.published.slice(0, 4)]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {video.why && <p className="lesson-video-why">{video.why}</p>}
    </li>
  )
}

/** What a lesson's videos are chosen by. */
interface LessonVideosProps {
  /** The lesson's item. */
  item: KnowledgeStep
  /** The course path above it, root first. */
  path: KnowledgeStep[]
  /** The lesson. */
  lesson: string
}

/** The section's props: what the videos are chosen by, and its room. */
interface SectionProps extends LessonVideosProps {
  /** The panel's footer has folded to its icons, so the button does too. */
  folded?: boolean
}

/**
 * The videos at a lesson's end, with a YouTube key set.
 *
 * @param props Component props.
 * @returns The section, or nothing without a key.
 */
export default function LessonVideos(props: SectionProps) {
  // Unknown reads as no key, unlike a model: asking without one only fails.
  return useReadiness()?.data.youtube ? <Videos {...props} /> : null
}

/**
 * The videos, asked for and shown.
 *
 * @param props Component props.
 * @param props.item The lesson's item.
 * @param props.path The course path above it, root first.
 * @param props.lesson The lesson.
 * @param props.folded Show the Find button as its icon alone.
 * @returns The section, or nothing when no video fits.
 */
function Videos({ item, path, lesson, folded = false }: SectionProps) {
  const key = JSON.stringify([item.kind, item.title, path[0]?.title ?? ''])
  const isSection = item.kind === 'section'
  const search = useSyncExternalStore(subscribe, () => searches.get(key))
  useEffect(() => {
    const known = searches.get(key)
    // One that failed is tried again on the next visit.
    if (!known || known.error) look(key, { item, path, lesson }, isSection)
    // The key is what the videos depend on: item and path are new objects on
    // every render, and a rewritten lesson keeps its videos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  if (search?.error) {
    return (
      <p className="lesson-status lesson-videos-note">
        No videos: {search.error}{' '}
        <button type="button" onClick={() => look(key, { item, path, lesson })}>
          Try again
        </button>
      </p>
    )
  }
  const videos = search?.videos
  if (videos === null) {
    return (
      <div className="lesson-videos-note">
        <button
          type="button"
          className={`lesson-action lesson-find-videos${folded ? ' folded' : ''}`}
          aria-label="Find YouTube Videos"
          onClick={() => look(key, { item, path, lesson })}
          title="Find YouTube videos: Nova looks for a video or two on this section. Uses one or two of your key’s 100 searches a day"
        >
          <YouTubeGlyph />
          {!folded && 'Find YouTube Videos'}
        </button>
      </div>
    )
  }
  if (!videos) {
    const steps = search?.steps ?? []
    // A section only checking what it kept: no search to report.
    if (isSection && !steps.length) return null
    return (
      <div className="lesson-videos-note">
        <StepLine text={steps.at(-1) ?? 'Looking for videos on YouTube…'} steps={steps} />
      </div>
    )
  }
  if (!videos.length) {
    // Said for a section, whose reader asked.
    return isSection ? (
      <p className="lesson-status lesson-videos-note">No video found that teaches this section.</p>
    ) : null
  }
  return (
    <section className="lesson-videos" aria-label="Videos on YouTube">
      <h3>Videos on YouTube</h3>
      <ul>
        {videos.map((video) => (
          <VideoCard key={video.id} video={video} />
        ))}
      </ul>
      {/* YouTube's developer policies ask apps to show this. */}
      <p className="lesson-videos-terms">
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">
          YouTube’s Terms of Service
        </a>
      </p>
    </section>
  )
}
