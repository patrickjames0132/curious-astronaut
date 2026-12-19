[← Shipped history](../README.md) · Graph explorer & timeline

- [x] **Graph build should survive S2 being down without trapping the user**
      *(2026-08-14, unversioned; confirmed 2026-12-05)* —
      if Semantic Scholar is unavailable mid-build, the error message should be
      **dismissible** and the graph currently on screen restored (it must not stay
      greyed out). Frontend error handling around `fetchGraph`/`GraphExplorer`.
      *(From the `todos.md` inbox, 2026-07-08.)*

      **Closed 2026-12-05 in a Backlog audit; Patrick confirmed it works.**
      It shipped without the ticket being closed: the landing-page rework
      (commit c36f287, "The landing page is a chat bar", 2026-08-14) gave
      the graph's error overlay a Dismiss ✕ (`App.tsx`, `errorSet(null)`),
      and a failed build (`loadGraph.rejected`, `store/workspace.ts`) leaves
      `state.graph` alone, so the graph already on screen stays and is
      never greyed out.
