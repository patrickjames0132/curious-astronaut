/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The Skills modal: the reader's own instructions for Nova, each a Markdown
 * file in the server's data folder. Lists them with an on/off switch each; adds one by pasting
 * Markdown into the editor or dropping `.md` files on the modal; edits and
 * trashes them. Opened from the rail. See `README.md`.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import NovaWaiting from '../ui/NovaWaiting'
import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import {
  createSkill,
  listSkills,
  setSkillEnabled,
  trashSkill,
  updateSkill,
  type ReaderSkill,
  type SkillsFolder,
} from '../api'
import Fold from '../ui/Fold'
import Switch from '../ui/Switch'
import { usePresence } from '../ui/usePresence'
import DialogHeader from '../ui/DialogHeader'
import AnswerMarkdown from '../teacher/transcript/AnswerMarkdown'
import './skills.css'

/** What the editor holds: a new skill (no id) or an existing one's edit. */
interface Draft {
  /** The skill being edited; absent for a new one. */
  skill?: ReaderSkill
  name: string
  body: string
  /** The body shows rendered, in the box's place (v10.41.0): the box's
   *  height then, so nothing moves. */
  preview?: number
}

/**
 * A skill's Markdown as its preview shows it: without the header a pasted
 * file opens with (name, description), which isn't part of the instructions.
 *
 * @param body The body as written.
 * @returns The Markdown to render.
 */
export function previewText(body: string): string {
  return body.replace(/^\s*---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/, '')
}

/**
 * A skill's one-line summary for its row: its description, else its first
 * line of prose with Markdown's leading marks dropped.
 *
 * @param skill The skill.
 * @returns The line.
 */
export function skillSummary(skill: ReaderSkill): string {
  if (skill.description) return skill.description
  const line = skill.body.split('\n').find((text) => text.trim()) ?? ''
  return line.replace(/^\s*(#+|[-*>]|\d+\.)\s*/, '').trim()
}

/**
 * Render the Skills modal.
 *
 * @param props Component props.
 * @param props.open Whether it is shown.
 * @param props.onClose Close it.
 * @returns The modal, or null while closed.
 */
export default function SkillsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [folder, setFolder] = useState<SkillsFolder | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  // Whether the blurb's What a skill can shape is unfolded (v10.8.0).
  const [aboutOpen, setAboutOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  // Opened, it starts on the list, whatever it was closed on. While rendering,
  // not in an effect: that drew one frame of the old editor first, and Nova
  // came and went in its header (Patrick, 2026-12-29).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setDraft(null)
      setError(null)
    }
  }

  const refresh = useCallback(async () => {
    try {
      setFolder(await listSkills())
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }, [])

  // Read the folder afresh on every open: a file edited in another editor
  // meanwhile shows as it is now.
  useEffect(() => {
    if (open) void refresh()
  }, [open, refresh])

  // Escape leaves the editor first, then the modal.
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (draft) setDraft(null)
      else onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, draft, onClose])

  const replace = (saved: ReaderSkill) =>
    setFolder((current) =>
      current
        ? {
            ...current,
            skills: current.skills.map((skill) => (skill.id === saved.id ? saved : skill)),
          }
        : current,
    )

  const onToggle = async (skill: ReaderSkill, enabled: boolean) => {
    setError(null)
    replace({ ...skill, enabled })
    try {
      replace(await setSkillEnabled(skill.id, enabled))
    } catch (failure) {
      replace(skill)
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const onTrash = async (skill: ReaderSkill) => {
    setError(null)
    try {
      await trashSkill(skill.id)
      await refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    }
  }

  const onSave = async (event: FormEvent) => {
    event.preventDefault()
    if (!draft) return
    setSaving(true)
    setError(null)
    try {
      if (draft.skill) {
        await updateSkill(draft.skill.id, {
          name: draft.name,
          body: draft.body,
          version: draft.skill.version,
        })
      } else {
        await createSkill({ text: draft.body, name: draft.name.trim() })
      }
      // The list first, or it showed for a moment as it was.
      await refresh()
      setDraft(null)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setSaving(false)
    }
  }

  // Dropped or chosen files: each `.md` (or `.txt`) becomes a skill as it is.
  const addFiles = async (files: File[]) => {
    setError(null)
    const failures: string[] = []
    for (const file of files) {
      if (!/\.(md|markdown|txt)$/i.test(file.name)) {
        failures.push(`${file.name}: not a Markdown file`)
        continue
      }
      try {
        await createSkill({ text: await file.text(), filename: file.name })
      } catch (failure) {
        failures.push(`${file.name}: ${failure instanceof Error ? failure.message : failure}`)
      }
    }
    if (failures.length) setError(failures.join('\n'))
    await refresh()
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    if (draft) return
    void addFiles([...event.dataTransfer.files])
  }

  // Fades out rather than vanishing (ui/usePresence).
  const presence = usePresence(open)
  if (!presence.present) return null

  const maxChars = folder?.max_chars ?? 20000
  const tooLong = !!draft && draft.body.length > maxChars

  const empty = folder?.skills.length === 0
  // Not while the list loads: an empty one would have Nova flash by the ✕.
  const novaInHeader = !!draft || !!folder?.skills.length
  return (
    <div
      className={`skills-backdrop${presence.closing ? ' closing' : ''}`}
      onClick={onClose}
      onAnimationEnd={presence.onAnimationEnd}
    >
      <section
        className={`skills-modal${dragging ? ' dragging' : ''}`}
        data-tour="skills-panel"
        role="dialog"
        aria-label="Skills"
        onClick={(event) => event.stopPropagation()}
        onDragOver={(event) => {
          event.preventDefault()
          if (!draft) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
        }}
        onDrop={onDrop}
      >
        {/* The house dialog's header (`ui/DialogHeader`), as the Library's
            dialogs wear it (Patrick: format Skills like them). */}
        <DialogHeader
          icon="✎"
          art={novaInHeader ? '/nova-skills.webp' : undefined}
          title={draft ? (draft.skill ? 'Edit skill' : 'New skill') : 'Skills'}
          subtitle={
            draft
              ? draft.skill
                ? draft.skill.name
                : 'Markdown, in your own words'
              : 'How Nova works with you'
          }
          onClose={onClose}
        />
        {/* Everything under the header scrolls as one. */}
        <div className="dialog-body">
          {error && (
            <div className="skills-error" role="alert">
              {error}
            </div>
          )}

          {draft ? (
            <form className="skills-editor" onSubmit={(event) => void onSave(event)}>
              <input
                className="field skills-name"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Name"
                aria-label="Skill name"
                autoFocus={!draft.skill}
              />
              {/* Hidden under the preview, not gone: its undo, its scroll and
                  the size it was dragged to are there on the way back. */}
              <textarea
                ref={bodyRef}
                className="field skills-body"
                hidden={draft.preview !== undefined}
                value={draft.body}
                onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                placeholder={
                  'Write or paste Markdown. For example:\n\n' +
                  'Keep answers under 150 words unless I ask for more.\n' +
                  'When you suggest papers, favor under-cited work over the famous ones.'
                }
                aria-label="Skill instructions"
                spellCheck
              />
              {draft.preview !== undefined && (
                <div
                  className="skills-preview"
                  role="region"
                  aria-label="Preview"
                  tabIndex={0}
                  style={{ height: draft.preview }}
                >
                  <AnswerMarkdown text={previewText(draft.body)} />
                </div>
              )}
              <div className="skills-editor-foot">
                <span className={`skills-count${tooLong ? ' over' : ''}`}>
                  {draft.body.length.toLocaleString()} / {maxChars.toLocaleString()}
                </span>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={draft.preview === undefined && !draft.body.trim()}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      preview:
                        draft.preview === undefined
                          ? (bodyRef.current?.offsetHeight ?? 0)
                          : undefined,
                    })
                  }
                  title={
                    draft.preview === undefined
                      ? 'See the Markdown rendered'
                      : 'Go back to the Markdown'
                  }
                >
                  {draft.preview === undefined ? 'Preview' : 'Edit'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setDraft(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={saving || tooLong || !draft.body.trim() || !draft.name.trim()}
                >
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="skills-blurb">
                <p>
                  Tell Nova how to work with you. You can activate and deactivate different skills
                  via the toggles. Skills apply wherever Nova answers you: chat, Skylab, lectures
                  and lessons.{' '}
                  <button
                    type="button"
                    className="link-btn skills-more"
                    aria-expanded={aboutOpen}
                    onClick={() => setAboutOpen(!aboutOpen)}
                  >
                    {aboutOpen ? 'Show less' : 'Show more'}
                  </button>
                </p>
                {/* What a skill can shape, folded by default so the list has
                    the room (Patrick). */}
                <Fold open={aboutOpen} className="skills-about">
                  <p>A skill can shape:</p>
                  <ul>
                    <li>
                      <b>How it writes</b>: tone, length, reading level, language, and format
                      (bullets, tables, always showing the equation), down to how an answer ends.
                    </li>
                    <li>
                      <b>What it looks for</b>: what it searches for and which papers it leads with,
                      like the most recent survey first, or under-cited work over the famous.
                    </li>
                    <li>
                      <b>How it teaches</b>: how lectures and lessons are framed (history first,
                      intuition before math), the analogies it reaches for, and the pace.
                    </li>
                    <li>
                      <b>How it codes</b>: a house style for the code it proposes in Skylab's
                      notebooks.
                    </li>
                    <li>
                      <b>Who you are</b>: your background, so it skips what you already know.
                    </li>
                  </ul>
                  <p className="skills-warn">
                    Skills shape Nova's prose and dialogue - never its research; it still searches
                    before it answers, grounds what it says in sources, and cites them.
                  </p>
                </Fold>
              </div>

              {/* The drop zone (the whole modal takes a drop; this lights). */}
              <div className={`drop-zone skills-add${dragging ? ' dragging' : ''}`}>
                <svg className="drop-zone-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5" />
                  <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                </svg>
                <div className="drop-zone-text">
                  <b>Drop .md files here</b>
                  <span>or write one, or pick files</span>
                </div>
                <div className="skills-add-buttons">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => fileRef.current?.click()}
                    title="Add Markdown files as skills"
                  >
                    Add files
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setDraft({ name: '', body: '' })}
                    title="Write a skill, or paste one in"
                  >
                    ＋ New skill
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".md,.markdown,.txt,text/markdown,text/plain"
                    multiple
                    hidden
                    onChange={(event) => {
                      const files = [...(event.target.files ?? [])]
                      event.target.value = ''
                      void addFiles(files)
                    }}
                  />
                </div>
              </div>

              <div className="skills-room">
                {folder && folder.skills.length > 0 && (
                  <ul className="skills-list">
                    {folder.skills.map((skill) => (
                      <li key={skill.id} className={`skills-row${skill.enabled ? '' : ' off'}`}>
                        <Switch
                          checked={skill.enabled}
                          label={`${skill.name}: ${skill.enabled ? 'on' : 'off'}`}
                          onChange={(enabled) => void onToggle(skill, enabled)}
                        />
                        <div className="skills-row-meta">
                          <div className="skills-row-name">📄 {skill.name}</div>
                          <div className="skills-row-summary">{skillSummary(skill)}</div>
                        </div>
                        <div className="skills-row-actions">
                          <button
                            type="button"
                            className="btn-ghost btn-small"
                            onClick={() => setDraft({ skill, name: skill.name, body: skill.body })}
                            title="Edit this skill"
                            aria-label={`Edit ${skill.name}`}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-ghost btn-small"
                            onClick={() => void onTrash(skill)}
                            title="Move this skill to the Trash"
                            aria-label={`Remove ${skill.name}`}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {empty && (
                  <NovaWaiting picture="/nova-skills.webp" className="dialog-empty">
                    No skills yet.
                  </NovaWaiting>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
