[← Shipped history](../README.md) · AI teacher & lectures

- [X] **Agent reliability: stronger model or sub-agent decomposition** — even
      with the hardened prompt, the agent sometimes skips `show_figure` (or
      tools generally) and answers from context. Two levers to explore: point
      `AGENT_MODEL` at a stronger model than the default (`TEACHER_MODEL`,
      Sonnet 4.6) just for the tool loop; or **break the loop into sub-agents**
      (e.g. a researcher that reads/expands and a writer that composes) so each
      keeps a **small, focused context** instead of one long conversation
      carrying every tool result. *(Patrick's observation while testing inline
      figures, 2026-07-04.)*
