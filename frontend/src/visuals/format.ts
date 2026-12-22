/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * How the kit writes a number for the reader, in readouts and control
 * values alike: fixed decimals, a true minus sign, no "−0.00".
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

/**
 * A number for the reader: fixed decimals, a true minus sign.
 *
 * @param value The number.
 * @param digits Decimals.
 * @returns Its text.
 */
export function shown(value: number, digits = 2): string {
  const text = value.toFixed(digits)
  return Number(text) === 0 ? (0).toFixed(digits) : text.replace('-', '−')
}
