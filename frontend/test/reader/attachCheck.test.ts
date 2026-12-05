/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 * Description: Is this PDF the paper? (v9.27.0) The title search over a PDF's
 * first pages that warns before the wrong file is attached.
 * Authors: Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { expect, it } from 'vitest'
import { readable, titleFound } from '../../src/reader/attachCheck'

it('finds the title across line breaks, hyphenation, case, punctuation and ligatures', () => {
  const firstPage = 'Provided proper attribution…\nATTENTION IS ALL\nYOU NEED\nAshish Vaswani'
  expect(titleFound('Attention Is All You Need', firstPage)).toBe(true)
  expect(titleFound('Deep Residual Learning', 'Deep Resid-\nual Learning for Image')).toBe(true)
  expect(titleFound('Efficient fine-tuning', 'Eﬃcient Fine-Tuning of LMs')).toBe(true)
})

it('says no when the file is something else, a book say', () => {
  const book = 'Deep Learning Ian Goodfellow Yoshua Bengio Aaron Courville Contents'
  expect(titleFound('Attention Is All You Need', book)).toBe(false)
})

it('can’t tell for a title too short to mean anything, or a PDF with no text', () => {
  expect(titleFound('GANs', 'A survey of GANs and other things')).toBeNull()
  expect(titleFound('Attention Is All You Need', '   ')).toBeNull()
})

it('quotes a PDF’s opening as words, dropping the glyphs its text layer spells as junk', () => {
  expect(readable('⎵ ⎵ Benchmarking  Multi-Tenant\nArchitectures')).toBe(
    'Benchmarking Multi-Tenant Architectures',
  )
  expect(readable(' Attention, “Is” All (2017)')).toBe('Attention, “Is” All (2017)')
})
