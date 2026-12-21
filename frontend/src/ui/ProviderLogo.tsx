/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * A data provider's logo (`public/logos/`): the white mark on the dark
 * theme, the black one on the light. Both images render and CSS shows the
 * one that fits, so a theme switch needs no re-render. Born in the first-run
 * setup's data-providers page (v9.57.0); moved here when the rail's
 * data-source cylinder started wearing the chosen one as a corner badge
 * (v9.88.0), so the two share one file map.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { Provider } from '../api'
import './providerLogo.css'

/** Each provider's logo files, under `public/logos/`. */
const FILES: Record<Provider, { dark: string; light: string }> = {
  s2: { dark: 'semanticscholar-dark.svg', light: 'semanticscholar-light.svg' },
  openalex: { dark: 'openalex-mark-white.png', light: 'openalex-mark.png' },
}

/**
 * Render a provider's logo, as a theme-matched pair of images.
 *
 * @param props The logo's props.
 * @param props.provider Whose logo.
 * @param props.className Optional class on both images, for sizing where
 *   they sit.
 * @returns The pair of decorative images.
 */
export default function ProviderLogo({
  provider,
  className,
}: {
  provider: Provider
  className?: string
}) {
  const files = FILES[provider]
  const extra = className ? ` ${className}` : ''
  return (
    <>
      <img className={`provider-logo is-dark${extra}`} src={`/logos/${files.dark}`} alt="" />
      <img className={`provider-logo is-light${extra}`} src={`/logos/${files.light}`} alt="" />
    </>
  )
}
