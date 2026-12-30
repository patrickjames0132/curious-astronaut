# `integrations/youtube`

The YouTube Data API client behind a lesson's videos (v10.40.0). Two calls:

- **`search(query)`** finds up to 10 embeddable videos (strict safe search),
  then looks them up, since a search result has no duration or view count.
- **`details(ids)`** looks ids up and leaves out any that are deleted,
  private, live or no longer embeddable. It's how a lesson that kept a
  video's id finds out whether the video still exists.

Every failure is a `YouTubeError` already in the reader's words.

## Decisions

- **Optional.** `providers.youtube.api_key` is empty by default; `ready()`
  is false without it and lessons show no videos.
- **The key goes in the `X-Goog-Api-Key` header**, not the URL, so it can't
  reach a log or an error.
- **Details live a week, then go.** YouTube's developer policies allow API
  data to be stored 30 days before it's refreshed or deleted. Lessons are
  cached forever, so they must never hold a title or a view count: what is
  kept for good is a video's id and the tutor's own note
  (`routes/knowledge.api_videos`). Every lookup that asks YouTube also
  deletes the stale details of videos nobody has opened since.
- **Quota.** By default a project gets 100 searches a day, and 10,000 units
  for everything else (a lookup of up to 50 ids is one). It resets at
  midnight Pacific, so a spent quota is said, not retried.

- **Terms.** Videos come from YouTube under its
  [Terms of Service](https://www.youtube.com/t/terms) and
  [Google's Privacy Policy](https://policies.google.com/privacy). The developer policies ask apps to
  show the terms, so a lesson links them under its videos (v10.40.1).

## Verified by

`test/curious_astronaut/integrations/youtube/test_client.py`, with `urlopen`
faked: no network.
