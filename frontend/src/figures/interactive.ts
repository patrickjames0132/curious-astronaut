/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * ✦ on a figure card (v10.11.0): the question that asks Nova to have the
 * visualizer rebuild a figure as an interactive visual, and the figure as
 * the request carries it, its picture read by the server where it lives.
 * Shared by the chat (`teacher/Teacher`) and the Knowledge Graph's lessons
 * (`knowledge/KnowledgePanel`).
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { AnswerFigure, ChosenFigure } from '../api'

/**
 * A figure's designation, if it has one: a lesson's web image is labelled
 * just "Image", which names nothing.
 *
 * @param figure The card's figure.
 * @returns Its label, or null.
 */
function designation(figure: AnswerFigure): string | null {
  const label = figure.label?.trim()
  return label && label.toLowerCase() !== 'image' ? label : null
}

/**
 * The question ✦ asks, naming the figure as its card does.
 *
 * @param figure The card's figure.
 * @returns The message, as the user turn shows it.
 */
export function interactiveMessage(figure: AnswerFigure): string {
  const label = designation(figure)
  const title = figure.title?.trim()
  const named = label
    ? `${label}${title ? ` of “${title}”` : ''}`
    : title
      ? `this figure of “${title}”`
      : 'this figure'
  return `Make ${named} interactive, as a visual I can play with.`
}

/**
 * The figure as a question carries it: its image, label and paper.
 *
 * @param figure The card's figure.
 * @returns What the request sends.
 */
export function chosenFigure(figure: AnswerFigure): ChosenFigure {
  return { image: figure.image, label: designation(figure), title: figure.title ?? null }
}
