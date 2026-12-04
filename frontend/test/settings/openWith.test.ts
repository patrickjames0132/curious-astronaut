/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: "Open notebooks with" in Settings — one app per line as `Name: command`, a
 *   half-typed line not yet an app, and colons inside the command kept.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { parseOpenWith } from '../../src/settings/SettingsModal'

it('reads one app per line, skipping lines that aren’t apps yet', () => {
  expect(
    parseOpenWith(
      'Spyder: spyder {file}\n\nSublime: open -a "Sublime Text" {file}\nhalf typed\nName:',
    ),
  ).toEqual([
    { name: 'Spyder', command: 'spyder {file}' },
    { name: 'Sublime', command: 'open -a "Sublime Text" {file}' },
  ])
})

it('keeps colons inside a command (a Windows path)', () => {
  expect(parseOpenWith('Editor: C:\\Tools\\edit.exe {file}')).toEqual([
    { name: 'Editor', command: 'C:\\Tools\\edit.exe {file}' },
  ])
})
