/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Typed client for the Curious Astronaut backend API.
 *
 * Split by concern into sibling modules; this barrel re-exports them so callers
 * keep importing everything from `./api`:
 *   search   — live (S2) + local seed search, and the field-picker vocabulary
 *   graph    — the paper neighborhood graph, detail hydration, figures
 *   reader   — a paper's ar5iv render as a structured document (Reader card)
 *   reviews  — what the field objected to in a paper (Criticisms card)
 *   frontier — the papers that cited a paper recently (Frontier card)
 *   agents   — streaming lecture, Q&A, and offline library chat (SSE)
 *   sources  — the user's local semantic library (bring-your-own sources)
 *   attachments — a PDF attached to a paper for its Reader (v9.30.0)
 *   mentions — the composer's `@` paper lookup
 *   sessions — saved workspaces (graph + transcript)
 *   settings — the settings modal's config-file read/write
 *   skylab   — the reader's workspace of notes on disk (Skylab, v9.17.0)
 *   skills   — the reader's own skills for Nova, a folder of Markdown files
 *   watch    — Nova keeps watch: Sentinel's inbox (v10.10.0)
 *   known    — Memory: the shared knowledge base (2026-12-30, renamed from
 *              "What You Know" 2026-12-31)
 *   sse      — the shared text/event-stream reader (internal)
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

export * from './search'
export * from './mentions'
export * from './graph'
export * from './knowledge'
export * from './reader'
export * from './reviews'
export * from './frontier'
export * from './agents'
export * from './sources'
export * from './attachments'
export * from './sessions'
export * from './settings'
export * from './skylab'
export * from './skills'
export * from './watch'
export * from './known'
