/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The reader's skills for Nova: Markdown files in a folder of their own, each
 * saying how they want Nova to work with them. Backs the Skills modal.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import { request } from './fetch'
/** One skill, as `GET /api/skills` lists it. */
export interface ReaderSkill {
  /** The file's name without `.md`. */
  id: string
  name: string
  /** A line under the name; empty unless the file's header has one. */
  description: string
  enabled: boolean
  /** The instructions Nova is given. */
  body: string
  /** The file's modification time in nanoseconds, as a string (too long for a JS number). */
  version: string
}

/** The skills folder and what's in it. */
export interface SkillsFolder {
  /** The folder, for display (`~/nova-skills`). */
  folder: string
  /** Its full path, for copying. */
  folder_path: string
  /** The longest skill the server saves. */
  max_chars: number
  skills: ReaderSkill[]
}

/** A request the skills folder refused, with its HTTP status (409: changed on disk). */
export class SkillsRequestError extends Error {
  status: number

  /**
   * @param message The server's message, for the reader.
   * @param status The HTTP status.
   */
  constructor(message: string, status: number) {
    super(message)
    this.name = 'SkillsRequestError'
    this.status = status
  }
}

/**
 * Send one skills request and read its JSON, throwing the server's message on failure.
 *
 * @param url The endpoint.
 * @param init The request options; a `body` object is sent as JSON.
 * @param init.method The HTTP method (GET when absent).
 * @param init.body The JSON body, if any.
 * @returns The parsed response.
 * @throws {SkillsRequestError} With the server's message and status on failure.
 */
async function call<Result>(
  url: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Result> {
  const res = await request(url, {
    method: init.method ?? 'GET',
    headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok)
    throw new SkillsRequestError(data.error || `Skills request failed (${res.status})`, res.status)
  return data as Result
}

/**
 * List the skills folder.
 *
 * @returns The folder and every skill in it, by name.
 */
export function listSkills(): Promise<SkillsFolder> {
  return call('/api/skills')
}

/**
 * Add a skill from pasted or dropped Markdown.
 *
 * @param skill The new skill.
 * @param skill.text Its Markdown, header and all.
 * @param skill.name The name typed for it; wins over the header's.
 * @param skill.filename The dropped file's name, a fallback for the name.
 * @returns The skill as saved.
 */
export function createSkill(skill: {
  text: string
  name?: string
  filename?: string
}): Promise<ReaderSkill> {
  return call('/api/skills', { method: 'POST', body: skill })
}

/**
 * Save a skill's name and instructions.
 *
 * @param id The skill's id.
 * @param edit The edit.
 * @param edit.name Its name.
 * @param edit.body Its instructions.
 * @param edit.version The version it was read at; a 409 means it changed on disk.
 * @returns The skill as saved.
 */
export function updateSkill(
  id: string,
  edit: { name: string; body: string; version: string },
): Promise<ReaderSkill> {
  return call(`/api/skills/${encodeURIComponent(id)}`, { method: 'PUT', body: edit })
}

/**
 * Switch a skill on or off.
 *
 * @param id The skill's id.
 * @param enabled Whether Nova follows it.
 * @returns The skill as saved.
 */
export function setSkillEnabled(id: string, enabled: boolean): Promise<ReaderSkill> {
  return call(`/api/skills/${encodeURIComponent(id)}/enabled`, {
    method: 'POST',
    body: { enabled },
  })
}

/**
 * Move a skill to the system Trash.
 *
 * @param id The skill's id.
 * @returns Once it's gone.
 */
export async function trashSkill(id: string): Promise<void> {
  await call(`/api/skills/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
