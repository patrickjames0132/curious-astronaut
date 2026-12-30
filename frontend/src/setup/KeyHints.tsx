/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Where each optional key comes from and what it gives, in the same words
 * under its field in the first-run setup and in Settings.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/**
 * A link out of the app, to where a key is made: in a new tab, and labelled
 * with its own address (less the scheme and www.) so the reader sees where
 * it goes.
 *
 * @param props Component props.
 * @param props.href The full URL.
 * @returns The link.
 */
export function ExternalLink({ href }: { href: string }) {
  return (
    <a className="key-link" href={href} target="_blank" rel="noreferrer">
      {href.replace(/^https?:\/\/(www\.)?/, '')}
    </a>
  )
}

/**
 * Semantic Scholar's.
 *
 * @returns The words.
 */
export function S2KeyHint() {
  return (
    <>
      Free, from <ExternalLink href="https://www.semanticscholar.org/product/api" />. It can take a
      few days to arrive.
    </>
  )
}

/**
 * OpenAlex's: its email and its key.
 *
 * @returns The words.
 */
export function OpenAlexKeyHint() {
  return (
    <>
      Sign up free at <ExternalLink href="https://openalex.org/signup" />; with your email, OpenAlex
      answers faster even without a key. Then get a key from{' '}
      <ExternalLink href="https://openalex.org/settings/api-key" /> to raise the daily usage cap
      from $0.10 to $1.
    </>
  )
}

/**
 * YouTube's, for the videos in lessons.
 *
 * @returns The words.
 */
export function YouTubeKeyHint() {
  return (
    <>
      Free, from a Google Cloud project: turn on the YouTube Data API v3 at{' '}
      <ExternalLink href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" />,
      then create an API key. It allows 100 searches a day; a lesson uses one or two, once.
    </>
  )
}
