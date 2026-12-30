/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A lesson's YouTube videos (v10.40.0), at its end: at most two, picked by the
 * tutor from what YouTube's search returned, each with its title, channel and
 * what it adds. Asked for when a finished lesson is on screen, so lessons
 * written in the background spend none of the day's searches. The thumbnail
 * plays the video in place, in YouTube's own player; the title opens it on
 * YouTube. No video fits: nothing shows.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { useEffect, useState } from 'react'
import { fetchLessonVideos, type KnowledgeStep, type LessonVideo } from '../api'
import { useReadiness } from '../setup/readiness'

/** Lessons already asked about, so reopening one while the tutor is still
 *  looking doesn't spend a second search. A failure is forgotten. */
const asked = new Map<string, Promise<LessonVideo[]>>()

/**
 * A lesson's videos, asked for once per idea and course.
 *
 * @param key The idea and its course.
 * @param item The lesson's item.
 * @param path The course path above it, root first.
 * @param lesson The lesson.
 * @returns The videos.
 */
function videosFor(
  key: string,
  item: KnowledgeStep,
  path: KnowledgeStep[],
  lesson: string,
): Promise<LessonVideo[]> {
  const known = asked.get(key)
  if (known) return known
  const asking = fetchLessonVideos({ item, path, lesson })
  asked.set(key, asking)
  asking.catch(() => asked.delete(key))
  return asking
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

/**
 * The videos at a lesson's end, with a YouTube key set.
 *
 * @param props Component props.
 * @returns The section, or nothing without a key.
 */
export default function LessonVideos(props: LessonVideosProps) {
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
 * @returns The section, or nothing when no video fits.
 */
function Videos({ item, path, lesson }: LessonVideosProps) {
  const key = JSON.stringify([item.kind, item.title, path[0]?.title ?? ''])
  const [videos, setVideos] = useState<LessonVideo[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let gone = false
    setVideos(null)
    setError('')
    videosFor(key, item, path, lesson).then(
      (found) => !gone && setVideos(found),
      (reason: Error) => !gone && setError(reason.message),
    )
    return () => {
      gone = true
    }
    // The key is what the videos depend on: item and path are new objects on
    // every render, and a rewritten lesson keeps its videos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt])

  if (error) {
    return (
      <p className="lesson-status lesson-videos-note">
        No videos: {error}{' '}
        <button type="button" onClick={() => setAttempt((previous) => previous + 1)}>
          Try again
        </button>
      </p>
    )
  }
  if (!videos) {
    return (
      <p className="lesson-status lesson-videos-note" role="status">
        <span className="spin" /> Looking for videos on YouTube…
      </p>
    )
  }
  if (!videos.length) return null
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
