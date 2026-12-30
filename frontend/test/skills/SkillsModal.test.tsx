// @vitest-environment jsdom
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: The Skills modal — the reader's own instructions for Nova: listing with a
 *   switch each, a new skill pasted into the editor, an edit, a file dropped on it, the
 *   Trash, and the row's one-line summary.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as api from '../../src/api'
import type { ReaderSkill } from '../../src/api'
import SkillsModal, { previewText, skillSummary } from '../../src/skills/SkillsModal'

const BRIEF: ReaderSkill = {
  id: 'brief',
  name: 'Brief',
  description: '',
  enabled: true,
  body: '# Length\nKeep answers short.',
  version: '1',
}

beforeEach(() => {
  vi.spyOn(api, 'listSkills').mockResolvedValue({
    max_chars: 20000,
    skills: [BRIEF],
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('summarises a skill by its description, else its first line of prose', () => {
  expect(skillSummary(BRIEF)).toBe('Length')
  expect(skillSummary({ ...BRIEF, description: 'Short answers.' })).toBe('Short answers.')
})

it('lists the skills with a switch each, and switches one off', async () => {
  const toggle = vi.spyOn(api, 'setSkillEnabled').mockResolvedValue({ ...BRIEF, enabled: false })
  render(<SkillsModal open onClose={vi.fn()} />)
  const control = await screen.findByLabelText('Brief: on')
  fireEvent.click(control)
  expect(toggle).toHaveBeenCalledWith('brief', false)
  await screen.findByLabelText('Brief: off')
})

it('folds what a skill can shape behind Show more, and back with Show less', async () => {
  render(<SkillsModal open onClose={vi.fn()} />)
  await screen.findByLabelText('Brief: on')
  // Folded, the list has the room; the lead-in stays.
  expect(screen.queryByText(/How it writes/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
  expect(screen.getByText(/How it writes/)).toBeTruthy()
  expect(screen.getByText(/never its research/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
  expect(screen.getByRole('button', { name: 'Show more' }).getAttribute('aria-expanded')).toBe(
    'false',
  )
})

it('saves pasted Markdown as a new skill, once it has a name', async () => {
  const create = vi.spyOn(api, 'createSkill').mockResolvedValue(BRIEF)
  render(<SkillsModal open onClose={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: '＋ New skill' }))
  fireEvent.change(screen.getByLabelText('Skill instructions'), {
    target: { value: 'Talk like a pirate.' },
  })
  // No saving a skill without a name (Patrick, 2026-12-21).
  const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText('Skill name'), { target: { value: ' Pirate ' } })
  expect(save.disabled).toBe(false)
  fireEvent.click(save)
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith({ text: 'Talk like a pirate.', name: 'Pirate' }),
  )
  await screen.findByLabelText('Brief: on') // back on the list
})

it('edits a skill at the version it was read', async () => {
  const update = vi.spyOn(api, 'updateSkill').mockResolvedValue(BRIEF)
  render(<SkillsModal open onClose={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Brief' }))
  fireEvent.change(screen.getByLabelText('Skill instructions'), { target: { value: 'Shorter.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith('brief', { name: 'Brief', body: 'Shorter.', version: '1' }),
  )
})

it('previews the Markdown in the box’s place, and goes back to it as it was (v10.41.0)', async () => {
  render(<SkillsModal open onClose={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Brief' }))
  const box = screen.getByLabelText('Skill instructions') as HTMLTextAreaElement
  fireEvent.change(box, { target: { value: '# Tone\n\n- Be **kind**' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
  expect(screen.getByRole('heading', { name: 'Tone' })).toBeTruthy()
  expect(screen.getByText('kind').tagName).toBe('STRONG')
  // Hidden, never remounted: its undo and scroll are kept.
  expect(box.hidden && box.isConnected).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
  expect(screen.queryByRole('heading', { name: 'Tone' })).toBeNull()
  expect(box.hidden).toBe(false)
  expect(box.value).toBe('# Tone\n\n- Be **kind**')
})

it('has nothing to preview while a skill is empty, and leaves a pasted header out', async () => {
  render(<SkillsModal open onClose={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: '＋ New skill' }))
  expect((screen.getByRole('button', { name: 'Preview' }) as HTMLButtonElement).disabled).toBe(true)
  expect(previewText('---\nname: Brief\n---\nKeep it short.')).toBe('Keep it short.')
  expect(previewText('One.\n\n---\n\nTwo.\n\n---\n')).toBe('One.\n\n---\n\nTwo.\n\n---\n')
})

it('adds a dropped Markdown file as it is, and refuses anything else', async () => {
  const create = vi.spyOn(api, 'createSkill').mockResolvedValue(BRIEF)
  render(<SkillsModal open onClose={vi.fn()} />)
  const dialog = await screen.findByRole('dialog', { name: 'Skills' })
  const skill = new File(['Be kind.'], 'kind.md', { type: 'text/markdown' })
  const image = new File(['x'], 'photo.png', { type: 'image/png' })
  fireEvent.drop(dialog, { dataTransfer: { files: [skill, image] } })
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith({ text: 'Be kind.', filename: 'kind.md' }),
  )
  expect(create).toHaveBeenCalledTimes(1)
  await screen.findByText(/photo\.png: not a Markdown file/)
})

it('moves a skill to the Trash', async () => {
  const trash = vi.spyOn(api, 'trashSkill').mockResolvedValue()
  render(<SkillsModal open onClose={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Remove Brief' }))
  await waitFor(() => expect(trash).toHaveBeenCalledWith('brief'))
})

it('has no Nova by the ✕ while the list loads, nor once it is empty', async () => {
  let answer: (folder: api.SkillsFolder) => void = () => {}
  vi.spyOn(api, 'listSkills').mockReturnValue(
    new Promise((resolve) => {
      answer = resolve
    }),
  )
  render(<SkillsModal open onClose={vi.fn()} />)
  expect(document.querySelector('.dialog-art')).toBeNull()
  answer({ max_chars: 20000, skills: [] })
  await screen.findByText('No skills yet.')
  expect(document.querySelector('.dialog-art')).toBeNull()
})

it('reopens on the list, with no trace of an editor it was closed on (v10.41.0)', async () => {
  vi.spyOn(api, 'listSkills').mockResolvedValue({ max_chars: 20000, skills: [] })
  const { rerender } = render(<SkillsModal open onClose={vi.fn()} />)
  fireEvent.click(await screen.findByRole('button', { name: '＋ New skill' }))
  expect(document.querySelector('.dialog-art')).toBeTruthy()
  rerender(<SkillsModal open={false} onClose={vi.fn()} />)
  rerender(<SkillsModal open onClose={vi.fn()} />)
  // Drawn once with the editor, the header kept Nova to fade out.
  expect(document.querySelector('.dialog-art')).toBeNull()
  expect(screen.queryByLabelText('Skill name')).toBeNull()
  await screen.findByText('No skills yet.')
})
