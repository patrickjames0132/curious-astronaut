/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Skylab's pure path rules — parents, lineage, finding an entry, where new things go, renames.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { describe, expect, it } from 'vitest'
import type { SkylabEntry } from '../../src/api'
import {
  findEntry,
  isWithin,
  lineage,
  movedPath,
  parentOf,
  rowName,
  targetFolder,
  visibleRows,
} from '../../src/skylab/paths'

const TREE: SkylabEntry[] = [
  {
    name: 'RL',
    path: 'RL',
    kind: 'folder',
    children: [
      {
        name: 'Atari',
        path: 'RL/Atari',
        kind: 'folder',
        children: [{ name: 'notes.md', path: 'RL/Atari/notes.md', kind: 'note' }],
      },
    ],
  },
  { name: 'top.md', path: 'top.md', kind: 'note' },
]

describe('paths', () => {
  it('finds parents and lineage', () => {
    expect(parentOf('RL/Atari/notes.md')).toBe('RL/Atari')
    expect(parentOf('top.md')).toBe('')
    expect(lineage('RL/Atari/notes.md')).toEqual(['RL', 'RL/Atari', 'RL/Atari/notes.md'])
    expect(lineage('')).toEqual([])
  })

  it('finds an entry anywhere in the tree', () => {
    expect(findEntry(TREE, 'RL/Atari/notes.md')?.name).toBe('notes.md')
    expect(findEntry(TREE, 'RL/Pong')).toBeUndefined()
  })

  it('puts new things in the selected folder, or the selected note’s folder', () => {
    expect(targetFolder(TREE, null)).toBe('')
    expect(targetFolder(TREE, 'RL/Atari')).toBe('RL/Atari')
    expect(targetFolder(TREE, 'RL/Atari/notes.md')).toBe('RL/Atari')
    expect(targetFolder(TREE, 'gone')).toBe('')
  })

  it('names a note without its .md', () => {
    expect(rowName({ name: 'notes.md', path: 'notes.md', kind: 'note' })).toBe('notes')
    expect(rowName({ name: 'pic.png', path: 'pic.png', kind: 'file' })).toBe('pic.png')
  })

  it('moves paths under a renamed folder, and nothing else', () => {
    expect(movedPath('RL/Atari/notes.md', 'RL', 'Deep RL')).toBe('Deep RL/Atari/notes.md')
    expect(movedPath('RL', 'RL', 'Deep RL')).toBe('Deep RL')
    expect(movedPath('RLX/notes.md', 'RL', 'Deep RL')).toBe('RLX/notes.md')
    expect(isWithin('RL/Atari', 'RL')).toBe(true)
    expect(isWithin('RLX', 'RL')).toBe(false)
    expect(isWithin(null, 'RL')).toBe(false)
  })
})

it('lists the rows on screen in order, a folded folder hiding its children', () => {
  const tree = [
    {
      name: 'A',
      path: 'A',
      kind: 'folder' as const,
      children: [
        {
          name: 'B',
          path: 'A/B',
          kind: 'folder' as const,
          children: [{ name: 'c.md', path: 'A/B/c.md', kind: 'note' as const }],
        },
        { name: 'd.md', path: 'A/d.md', kind: 'note' as const },
      ],
    },
    { name: 'e.md', path: 'e.md', kind: 'note' as const },
  ]
  expect(visibleRows(tree, new Set(['A']))).toEqual(['A', 'A/B', 'A/d.md', 'e.md'])
  expect(visibleRows(tree, new Set(['A', 'A/B']))).toEqual([
    'A',
    'A/B',
    'A/B/c.md',
    'A/d.md',
    'e.md',
  ])
  expect(visibleRows(tree, new Set())).toEqual(['A', 'e.md'])
})
