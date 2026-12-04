/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Nova's proposals — nothing changes until accepted; a cell replaced, new cells kept in
 *   their order however they're accepted, a note added to or replaced; reject leaves the file;
 *   Undo takes a change back and forgets it; nothing accepted for a file not on screen; accept-all.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { afterEach, expect, it } from 'vitest'
import { showFile } from '../../src/skylab/onScreen'
import {
  accept,
  clearProposals,
  pendingIn,
  propose,
  proposalFor,
  reject,
  settleAll,
  undo,
} from '../../src/skylab/proposals'
import { fakeCells, fakeNote } from './notebook/fakeCells'

let hide: () => void = () => {}

afterEach(() => {
  hide()
  clearProposals()
})

/**
 * Put a notebook on screen.
 *
 * @param sources Its cells' sources.
 * @returns Its fake cells.
 */
function notebook(...sources: string[]) {
  const fake = fakeCells(...sources)
  hide = showFile({ path: 'n.ipynb', content: () => '{}', cells: fake.cells })
  return fake
}

it('changes nothing until a proposal is accepted, then keeps its Undo', () => {
  const { sources } = notebook('a = 1', 'b = 2')
  const proposal = propose('n.ipynb', 'b = 20', { kind: 'cell', cellId: 'c2' })
  expect(sources()).toEqual(['a = 1', 'b = 2'])
  expect(pendingIn('n.ipynb')).toEqual([proposal])
  // The same block proposed again is the same proposal.
  expect(propose('n.ipynb', 'b = 20', { kind: 'cell', cellId: 'c2' })).toBe(proposal)

  expect(accept(proposal.id)).toBe(true)
  expect(sources()).toEqual(['a = 1', 'b = 20'])
  expect(proposalFor('n.ipynb', 'b = 20')).toMatchObject({
    status: 'accepted',
    label: 'Cell 2 changed.',
  })
  expect(pendingIn('n.ipynb')).toEqual([])

  undo(proposal.id)
  expect(sources()).toEqual(['a = 1', 'b = 2'])
  expect(proposalFor('n.ipynb', 'b = 20')).toBeUndefined()
})

it('keeps new cells in the order proposed, however they are accepted', () => {
  const { sources, types } = notebook('a = 1', 'z = 9')
  const first = propose('n.ipynb', '## Why', {
    kind: 'new-cell',
    afterId: 'c1',
    cellType: 'markdown',
  })
  const second = propose('n.ipynb', 'b = 2', { kind: 'new-cell', afterId: 'c1', cellType: 'code' })
  accept(second.id)
  accept(first.id)
  // The first goes after c1, but the second, accepted earlier, already sits there.
  expect(sources()).toEqual(['a = 1', '## Why', 'b = 2', 'z = 9'])
  expect(types()).toEqual(['code', 'markdown', 'code', 'code'])
  // In the order proposed, the second follows the first once both are in.
  const { sources: again } = notebook('a = 1', 'z = 9')
  const one = propose('n.ipynb', 'one', { kind: 'new-cell', afterId: 'c1', cellType: 'code' })
  const two = propose('n.ipynb', 'two', { kind: 'new-cell', afterId: 'c1', cellType: 'code' })
  accept(one.id)
  accept(two.id)
  expect(again()).toEqual(['a = 1', 'one', 'two', 'z = 9'])
})

it('rejects without touching the file, and accepts nothing for a file not on screen', () => {
  const { sources } = notebook('a = 1')
  const proposal = propose('n.ipynb', 'a = 2', { kind: 'cell', cellId: 'c1' })
  reject(proposal.id)
  expect(proposalFor('n.ipynb', 'a = 2')?.status).toBe('rejected')
  expect(sources()).toEqual(['a = 1'])
  const elsewhere = propose('other.ipynb', 'x', {
    kind: 'new-cell',
    afterId: null,
    cellType: 'code',
  })
  expect(accept(elsewhere.id)).toBe(false)
  expect(sources()).toEqual(['a = 1'])
})

it('adds to a note or replaces it, and settles every change at once', () => {
  const { note, text } = fakeNote('# SAC\n')
  hide = showFile({ path: 'sac.md', content: note.text, note })
  propose('sac.md', '## Critics', { kind: 'note', mode: 'append' })
  propose('sac.md', '## Actor', { kind: 'note', mode: 'append' })
  settleAll('sac.md', true)
  expect(text()).toBe('# SAC\n\n## Critics\n\n## Actor\n')
  const rewrite = propose('sac.md', '# Soft Actor-Critic', { kind: 'note', mode: 'replace' })
  settleAll('sac.md', false)
  expect(proposalFor('sac.md', '# Soft Actor-Critic')?.status).toBe('rejected')
  expect(rewrite.status).toBe('rejected')
  expect(text()).toBe('# SAC\n\n## Critics\n\n## Actor\n')
})
