/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * What a model costs, in Agent Settings (v10.44.0, Patrick): a pair of
 * prices beside each name in the open list, to compare by, and under the
 * chosen one a small table that says what the pair means. "$2 in, $10 out"
 * alone didn't: it names neither side, nor what a long prompt is.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { ModelPrice } from '../api'

/** Roughly how many English words a token is. */
const WORDS_PER_TOKEN = 0.75

/**
 * A price in dollars, cents shown only when there are any.
 *
 * @param amount The dollars.
 * @returns E.g. `$4`, `$1.50`, `$0.075`.
 */
function dollars(amount: number): string {
  if (Number.isInteger(amount)) return `$${amount}`
  return `$${amount.toFixed(3).replace(/0$/, '')}`
}

/**
 * A model's price beside its name in the list: input, then output.
 *
 * @param price The price.
 * @returns E.g. `$4 / $20`.
 */
export const priceTag = (price: ModelPrice) => `${dollars(price.input)} / ${dollars(price.output)}`

/**
 * About how many words some tokens are, to one figure or two.
 *
 * @param tokens The tokens.
 * @returns E.g. `200,000`.
 */
const aboutWords = (tokens: number) =>
  Number((tokens * WORDS_PER_TOKEN).toPrecision(2)).toLocaleString('en-US')

/**
 * The chosen model's price, as a table.
 *
 * @param props Component props.
 * @param props.price The price.
 * @returns The table.
 */
export default function PriceTable({ price }: { price: ModelPrice }) {
  const { long } = price
  const over = long && `${Math.round(long.over / 1000)}K`
  return (
    <div className="model-price">
      <table>
        <thead>
          <tr>
            <th scope="col">Pricing Matrix</th>
            <th scope="col">Input</th>
            <th scope="col">Output</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{long ? `Requests up to ${over}` : 'Every request'} (per 1M tokens)</th>
            <td>{dollars(price.input)}</td>
            <td>{dollars(price.output)}</td>
          </tr>
          {long && (
            <tr title={`About ${aboutWords(long.over)} words read at once`}>
              <th scope="row">Requests over {over} (per 1M tokens)</th>
              <td>{dollars(long.input)}</td>
              <td>{dollars(long.output)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
