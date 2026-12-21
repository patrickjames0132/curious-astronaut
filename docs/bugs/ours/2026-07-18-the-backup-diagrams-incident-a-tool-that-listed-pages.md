[← Notable bugs](../README.md) · Ours

# The backup-diagrams incident — a tool that listed pages without captions invited figure hallucination

*Found by Patrick browser-testing the v5.28.0 library-figures branch
(2026-07-18): asked for Sutton & Barto's Bellman backup diagrams, got the
Chapter-2 bandit parameter study confidently captioned as backup diagrams.*

- **Symptom.** The librarian attached a real, correctly-rendered figure
  (image and caption agreed — extraction was NOT at fault) whose content had
  nothing to do with the prose describing it: the model presented Figure 2.6
  (bandit parameter study) as "the backup diagrams for the Bellman optimality
  equations".
- **Root cause.** Three stacked design gaps, reconstructed from
  `data/curious-astronaut.log`. (1) The wanted backup diagrams are **uncaptioned inline
  graphics** — invisible to caption-anchored mining (the documented
  limitation, and textbooks hit it hard). (2) The tool's wrong-page message
  listed the pages that DO have figures **as bare page numbers** — an open
  invitation to grab blind, which the model did (pages 86, 116 missed → it
  took page 60's figure). (3) The success result **didn't echo the caption**,
  so the model never had a chance to notice the mismatch before describing
  the figure as what it wanted it to be.
- **Fix.** `resolve_page_figure`'s miss message now lists candidates **with
  their captions** ("only attach one if its caption matches — otherwise
  explain in prose"); `attach_source_figure`'s success result **echoes the
  attached caption** with describe-only-as-captioned instructions; both
  agents' prompts forbid attaching an unrelated figure as a stand-in.
- **Lesson / guard.** A tool result is the model's only eyes: any affordance
  it lists ("figures exist on pages…") WILL be used, so steering text must
  carry enough information (captions) to be used *correctly* — and every
  attach-style action should echo what was actually attached, because the
  model otherwise fills the gap with what it expected. Guarded by
  `test_resolve_page_figure_miss_lists_candidates_with_captions` and the
  caption-echo text in `agents/library_figures.py`.
