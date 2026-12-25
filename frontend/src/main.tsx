/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The React entry point — mounts <App> into the DOM inside the Redux
 * <Provider> and React StrictMode. At `#visuals` it mounts the interactive
 * visuals kit's preview page instead (`visuals/Gallery`, v9.97.0). Either
 * way the visuals' checker sits beside it (v10.1.0), so a visual Nova is
 * writing is checked wherever the reader is. The app's "Opening …" toasts
 * (`ui/OpeningToasts`, v10.21.0) are mounted beside it too.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'
import '@fontsource/fredoka/latin-600.css'
import './index.css'
import App from './App.tsx'
import { store } from './store'
import OpeningToasts from './ui/OpeningToasts'
import VisualChecker from './visuals/VisualChecker'

/** The visuals kit's preview, loaded only at #visuals: Mafs and its fonts
 *  stay out of the app's own bundle. */
const Gallery = lazy(() => import('./visuals/Gallery'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.location.hash === '#visuals' ? (
      <Suspense fallback={null}>
        <Gallery />
      </Suspense>
    ) : (
      <Provider store={store}>
        <App />
        <OpeningToasts />
      </Provider>
    )}
    <VisualChecker />
  </StrictMode>,
)
