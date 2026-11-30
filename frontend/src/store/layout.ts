/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Citation Graph's layout modes and the one the app falls back to when
 * nothing chose one: a fresh page load, going Home, a new chat or thread, and a
 * saved session from before the `layout` field. Force is the default (it was
 * Timeline from v2.4.1 until this constant replaced a dozen scattered
 * literals). A session that saved a layout keeps it. This is a leaf module so
 * `workspace.ts`, `explorations.ts` and `threadPersistence.ts`, which import
 * one another, can all read it without an import cycle.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/** How the Citation Graph places its papers. */
export type GraphLayout = 'force' | 'timeline'

/** The layout used whenever no saved or chosen layout applies. */
export const DEFAULT_LAYOUT: GraphLayout = 'force'
