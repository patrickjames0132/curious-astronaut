/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * The tour step lists: data only — the walking/spotlighting lives in
 * `Tour.tsx`; the `data-tour` attributes these selectors point at are planted
 * where each control renders (`search/Search.tsx`,
 * `graph/controls/GraphControls.tsx`, `detail/DetailPanel.tsx`,
 * `teacher/Teacher.tsx`).
 *
 * Seven phases, because the app has seven first-times: {@link HOME_TOUR}
 * covers the search surface and auto-runs on first launch, before any paper
 * is open; {@link CARDS_TOUR} covers a paper thread's card home (and meets Nova) and auto-runs
 * on the first one; {@link GRAPH_TOUR} covers the graph tools and auto-runs
 * on the first graph; {@link KNOWLEDGE_TOUR} covers the knowledge network and
 * auto-runs on the first course; {@link READER_TOUR} covers the Reader and
 * auto-runs on the first paper read; {@link CRITICISMS_TOUR} covers the
 * Criticisms card and auto-runs on the first one opened; {@link FRONTIER_TOUR}
 * covers the Frontier card the same way. `App.tsx` picks the list (and the
 * seen-flag) by which of the seven is on screen.
 * One more list, {@link SETTINGS_TOUR}, belongs to the settings modal, which
 * mounts it itself (the ? beside its ✕): its steps *stage* the section or
 * sub-page they point at, so the walk drives the modal's own nav.
 * Within a list, steps whose control isn't on screen skip themselves (the
 * year/citation sliders only render when the graph spans a range, the detail
 * panel needs a selected paper, the ask bar needs the assistant open),
 * so each list describes its phase's *maximal* tour.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */

import type { TourStep } from './Tour'

/** localStorage keys remembering each tour phase has auto-run once. */
export const TOUR_KEYS = {
  /** The pre-graph search tour — first launch. */
  home: 'curious_astronaut.tour.home',
  /** A paper thread's card home — the first paper opened. */
  cards: 'curious_astronaut.tour.cards',
  /** The knowledge network — the first course opened. */
  knowledge: 'curious_astronaut.tour.knowledge',
  /** The Reader — the first paper read. */
  reader: 'curious_astronaut.tour.reader',
  /** The Criticisms card — the first one opened. Its key keeps the card's
   *  first name, as its tool id does. */
  reviews: 'curious_astronaut.tour.reviews',
  /** The Frontier card — the first one opened. */
  frontier: 'curious_astronaut.tour.frontier',
  /** The graph-tools tour — first graph. */
  graph: 'curious_astronaut.tour.graph',
  /** The settings modal's tour — first time it is opened. */
  settings: 'curious_astronaut.tour.settings',
  /** Skylab — the first time it is opened. */
  skylab: 'curious_astronaut.tour.skylab',
} as const

/**
 * Whether Nova is here at all: beside a paper its panel is always mounted,
 * open or folded to the astronaut. (Probing the astronaut alone dropped every
 * Nova stop when the reader already had the panel open.)
 */
const NOVA_PRESENT = '[data-tour="assistant-panel"]'

/** Nova's own stop: the astronaut when the panel is closed, else the open panel. */
const NOVA_SPOT = '[data-tour="assistant-btn"], [data-tour="assistant-panel"]:not(.collapsed)'

/** What the 📚 in Nova's bar does: the home tour's stop and the docked panel's. */
const SOURCE_SCOPE_BODY =
  'The 📚 Sources beside it scopes what Nova may search among this exploration’s ' +
  'sources: all of them, a subset, or none at all. Checked means searchable — answers ' +
  'cite whatever passages they use by page. Nova only ever reads the sources an ' +
  'exploration holds; with none, a ＋ Sources stands here instead and adds some, ' +
  'from your library or new.'

/** What the model button in Nova's bar does: the home tour's stop and the docked panel's. */
const MODEL_PICKER_BODY =
  'The network icon in the bar picks which model answers in this chat, from every model your ' +
  'providers list. A dot on it means this chat has its own pick; “Settings default” ' +
  'goes back to the one Settings → Agents sets for the Researcher.'

/**
 * Where a question is asked, and what an edit does with it (v9.59.0): one
 * card for every shape of Nova's chat, full screen, docked or popped out
 * (Patrick: without it the tags' rules are invisible). The panel's stops
 * and the home tour's each carry it.
 */
const TAGS_BODY =
  'The tag on a question is where you asked it: General, or a paper and its tool, ' +
  'like “Attention › Reader”. Nova answers from there, so a question beside the ' +
  'Reader is about that paper, and one in Skylab about that note. Click a tag to go ' +
  'back. If Nova decides a question belongs to another paper, it asks it there and ' +
  'the tag says so; “Ask from … instead” puts it back, even before it has answered. ' +
  'Likewise “Answer as a question instead” and “Answer as a lecture instead” switch an answer the moment ' +
  'Nova picks one. The ✎ on any question edits ' +
  'it and sends it again, and everything after it goes. An edit keeps the tag: it ' +
  'takes you back to where it was first asked and asks it there, or here if that place ' +
  'is gone; “Ask from … instead” brings it back to where you were. Rather stay? Switch on “Chat from current page” in the edit box to ask it about what’s in ' +
  'front of you; it takes this place’s tag, and a highlighted passage it quoted is ' +
  'left out.'

/** Nova open: the first of its panel stops, in the cards tour and every tool tour. */
const CHAT_WITH_NOVA: TourStep = {
  target: '[data-tour="assistant-panel"]',
  stage: 'assistant',
  presentIf: NOVA_PRESENT,
  title: 'Chat with Nova',
  body:
    'This is Nova, open beside the view you’re in. Nova talks in the chat you were last ' +
    'in, so the conversation follows you from tool to tool and paper to paper.',
}

/**
 * The docked Nova panel, the same in every tool: its dock buttons, the turns, which chat it
 * talks in, its ⋮ menu (rename, re-summarize, delete), the "Showing:"
 * filter, the chat bar and its 📚 and model buttons. Spread into each tool
 * tour after its own Nova stop, and staged `'assistant'` so the panel is
 * open. The filter and the 📚 only render when they apply (a chat asked from
 * two places or more, uploaded sources), so they carry no `presentIf` and drop
 * out of the walk quietly when absent.
 */
const NOVA_PANEL_STOPS: TourStep[] = [
  {
    // Its own stop since v9.81.0 (Patrick), outlining the dock buttons and
    // the ✕ together; it was the tail of "Chat with Nova".
    target: '[data-tour="nova-dock"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Dock it, or pop it out',
    body:
      'The buttons by its ✕ dock it right or along the bottom, or pop it out as a window ' +
      'you can drag by its title. Its ✕ folds it back into the astronaut.',
  },
  {
    target: '[data-tour="dock-exploration"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Where Nova talks',
    body:
      'Under the title, the first name is the exploration Nova talks in. Click it to ' +
      'move to another, or ＋ New exploration to start fresh, without opening the ' +
      'sidebar. Rename or delete explorations from the sidebar’s ⋮ menu.',
  },
  {
    target: '[data-tour="dock-chat"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Which chat Nova talks in',
    body:
      'After the ›, the chat Nova is talking in. It’s the same chat beside every ' +
      'view, so the conversation follows you. Click it to switch to another chat, ' +
      'or ＋ New chat to start fresh.',
  },
  {
    target: '[data-tour="dock-chat-options"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Rename, re-summarize or delete a chat',
    body:
      'The ⋮ after the chat’s name has the same menu as the sidebar’s: Rename edits ' +
      'the name in place, Re-summarize names it again from everything asked in it, ' +
      'and Delete removes the chat and all its messages (never the exploration). ' +
      'There’s no undo. Delete your last chat and Nova starts a new one.',
  },
  {
    target: '[data-tour="assistant-turns"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'The conversation',
    body:
      'Each question sits over Nova’s reply. Open “steps” on a reply to see what Nova ' +
      'searched and read; a count like “6 new” or “grounded in …” opens to list the ' +
      'papers, sources and web pages behind it. The clock says how long it took. While Nova is still ' +
      'searching, “Quick response” beside “Working” answers now, from what it has. Ask while ' +
      'reading further up and the chat stays put: click the dots or ↓ above the bar to go down.',
  },
  {
    target: '[data-tour="assistant-turns"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Tags, and editing a question',
    body: TAGS_BODY,
  },
  {
    target: '[data-tour="chat-filter"]',
    stage: 'assistant',
    title: 'Show one place at a time',
    body:
      'A chat follows you between views, so it can mix questions asked beside the ' +
      'graph, a course and the Reader. Once it does, “Showing:” at the top of the chat ' +
      'filters it to the questions asked in one place. All shows everything.',
  },
  {
    target: '[data-tour="ask"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Ask Nova',
    body:
      'Type here and press Enter; Shift+Enter starts a new line. Type @ to bring a paper ' +
      'or another chat into the question.',
  },
  {
    target: '[data-tour="model-picker"]',
    stage: 'assistant',
    title: 'Pick the model for this chat',
    body: MODEL_PICKER_BODY,
  },
  {
    target: '[data-tour="source-scope"]',
    stage: 'assistant',
    title: 'Your library, in or out',
    body: SOURCE_SCOPE_BODY,
  },
]

/** The startup tour: the conversation, the rail, the chat bar and the rail's buttons, before any paper is open. */
export const HOME_TOUR: TourStep[] = [
  {
    target: '[data-tour="assistant-panel"]',
    title: 'Every answer is a way in',
    body:
      'Click a paper citation in an answer to highlight it on the current graph. Its ' +
      'graph icon opens that paper in its own thread: onto its graph if you are already ' +
      'on one, onto its cards otherwise. Select a passage of an answer for Explain, ' +
      'Simplify or Chat about it, and click a figure’s caption to open its source with the ' +
      'figure lit: a paper’s figure in its Reader, opening the paper as a thread here if ' +
      'it has none, a library figure in its source’s Reader. ✦ in a figure’s corner has ' +
      'Nova rebuild it as an interactive visual you can play with.',
  },
  {
    target: '[data-tour="assistant-panel"]',
    title: 'One chat, every view',
    body:
      'A paper keeps no conversation of its own: beside its graph, its course or its ' +
      'Reader, Nova talks in the chat you were last in. Each question is tagged with ' +
      'where you asked it; click a tag to go back there. Clicking an answer asked from ' +
      'another paper’s view, or its citations or quotes, takes you there and lights them.',
  },
  {
    target: '[data-tour="assistant-panel"]',
    title: 'Ask across papers',
    body:
      'Ask about another paper by name and the question goes there, answered from that ' +
      'paper while you stay put; ask for a lecture on it and you go there to be taught. ' +
      'Ask about several at once, to compare or connect them, and the answer draws on ' +
      'each, tagged General. “Ask from … instead” under a tag asks it where you typed it.',
  },
  {
    target: '[data-tour="assistant-panel"]',
    title: 'Sort a busy chat',
    body:
      'Once a chat spans several places, the Showing menu at its top shows only the ' +
      'questions asked from one. Type @ and pick another chat to bring it into the one ' +
      'you are in.',
  },
  {
    target: '[data-tour="rail"]',
    stage: 'rail',
    title: 'Your explorations live here',
    body:
      'Every exploration saves itself; there is no Save button. Ask a question or open a ' +
      'paper and a row appears here, named after what you were asking about and kept up ' +
      'to date as you work. Click a thread to pick it up where you left it. ✎ starts a ' +
      'new exploration; the one you leave is already saved.',
  },
  {
    target: '[data-tour="rail-collapse"]',
    stage: 'rail',
    presentIf: '[data-tour="rail"]',
    title: 'Make room',
    body:
      'Collapse the rail when the map wants the room: click the helmet at the top, or ' +
      'drag its right edge, which folds it away and pulls it back open. Collapsed, the ' +
      '🔭 opens your explorations in a small window.',
  },
  {
    target:
      '[data-tour="rail-threads"], [data-tour="rail-explorations"]:not(:has([data-tour="rail-threads"]))',
    stage: 'rail',
    presentIf: '[data-tour="rail"]',
    title: 'Chats, papers and sources',
    body:
      'An exploration’s threads nest under it in groups. 💬 Chats are your ' +
      'conversations, each named after its first question; 📄 Papers holds one thread per ' +
      'paper you open; 📚 Sources holds the books, PDFs and web pages Nova may search here. ' +
      'Chats’ ＋ starts another chat, so one can keep its search results while you talk ' +
      'about something else; Papers’ ＋ opens a chat with @ typed, ready to find a paper; ' +
      'Sources’ ＋ adds one from your library, or a new one. Click a source to read it, with ' +
      'Nova beside it; its ⋮ takes it out of this exploration. The carets fold each group. ' +
      'Bouncing dots mean Nova is still answering; a word like Teaching… or Reading…, ' +
      'in its card’s colour, says what a paper or source is working on.',
  },
  {
    target:
      '[data-tour="session-row"], [data-tour="rail-explorations"]:not(:has([data-tour="session-row"])) .rail-session',
    stage: 'rail',
    presentIf: '[data-tour="rail"]:not([data-explorations="0"])',
    title: 'Rename, delete, re-summarize',
    body:
      'Every row has a ⋮ menu, shown on hover: rename or delete an exploration or a thread, or ' +
      're-summarize a chat whose talk has moved on from its name. Deleting the last chat, ' +
      'once you’ve talked in it, leaves a new empty one.',
  },
  {
    target: '[data-tour="ask"]',
    needs: 'nova',
    title: 'Start here',
    body:
      'One box for everything. Ask a research question and Nova goes looking — ' +
      'through the literature, and through your own uploaded sources if you have any. ' +
      'Or paste an arXiv id or URL to open that paper straight away. No graph or ' +
      'library needed to begin; just saying hello stays a conversation.',
  },
  {
    target: '[data-tour="ask"]',
    needs: 'keyless',
    title: 'Start here',
    body:
      'Type a title, an author or a topic and press Enter to search Semantic Scholar or ' +
      'OpenAlex for papers, then click one to open it. Or paste an arXiv id or URL to ' +
      'open that paper straight away. With an AI model added in Settings → Agents → ' +
      'Model Providers, this box also talks to Nova, who searches for you and answers questions.',
  },
  {
    // Anchored to the bar itself: `@` is typed INTO it, so there is no control
    // to point at — which is the improvement over the toggle this replaced.
    target: '[data-tour="ask"]',
    title: 'Type @ to name a paper or a thread',
    body:
      'Start any word with @ and suggestions appear as you type: this exploration’s ' +
      'other chats first, then chats from your other explorations, ' +
      'each under its name, then papers. In a chat the top row is “Search for …”: press ' +
      'Enter and Curious Astronaut searches properly for what you typed and lists what it ' +
      'found. Arrow down onto a paper and Enter opens it in a thread of its own, as does a ' +
      'click. To ask about it here instead, click its Chat about, or press Shift+Enter: it ' +
      'attaches as a chip over the bar, for the question you type next, as a chat does on ' +
      'Enter. Inside a sentence, a paper attaches too. Backspace in an empty bar lets the ' +
      'last chip go. Searching lives here, in your chats: beside a ' +
      'graph, @ names papers already on that graph, and other chats.',
  },
  {
    target: '[data-tour="ask"]',
    needs: 'nova',
    title: 'While Nova answers',
    body:
      'Enter sends; Shift+Enter starts a new line. While Nova is still searching, “Quick ' +
      'response” beside “Working” stops the search and answers now, from what it has. A ' +
      'clock at the top right of each answer runs while it’s on its way, then says how ' +
      'long it took.',
  },
  {
    target: '[data-tour="assistant-turns"]',
    needs: 'nova',
    title: 'Tags, and editing a question',
    body: TAGS_BODY,
  },
  {
    target: '[data-tour="model-picker"]',
    presentIf: '[data-tour="model-picker"]',
    title: 'Pick the model for this chat',
    body: MODEL_PICKER_BODY,
  },
  {
    target: '[data-tour="source-scope"]',
    presentIf: '[data-tour="source-scope"]',
    title: 'Your library, in or out',
    body: SOURCE_SCOPE_BODY,
  },
  {
    target: '[data-tour="search-filters"]',
    title: 'Paper filters',
    body:
      'Restrict a paper search to a publication-year window, a field of study, or ' +
      'both. These are hard limits, not hints — and they apply to Nova’s own ' +
      'searches too, not just the direct lookup. They narrow papers, never your library ' +
      '(that’s the 📚 Sources chip beside them), and they live here, on ' +
      'your chats: over a graph Nova works from the graph instead of searching. ' +
      'Citation links on the graph are never filtered: those are edges somebody ' +
      'actually wrote.',
  },
  {
    target: '[data-tour="provider"]',
    title: 'Pick the data source',
    body:
      'The academic database the whole map is built from — Semantic Scholar or OpenAlex, ' +
      'chosen per graph. Each has different strengths (see the note under the graph ' +
      'controls once a map is up). Switching moves the paper you are in to the other source, ' +
      'its chats and course included, rather than opening it again beside itself; its graph ' +
      'rebuilds now if it is on screen, otherwise when you next open it.',
  },
  {
    target: '[data-tour="skylab-btn"]',
    title: 'Skylab, for your notes',
    body:
      'Skylab is where your notes and notebooks live: Markdown with math typeset as you write, ' +
      'and Python notebooks that run, as files on your Jupyter server, which JupyterLab opens ' +
      'too. Each exploration gets a folder there, and each paper a folder inside it, from the ' +
      'Skylab card on its page.',
  },
  {
    target: '[data-tour="watch-btn"]',
    title: 'Lookout',
    body:
      'Nova keeps a lookout for new papers around the papers you’ve opened in ' +
      'the explorations you’ve used lately, and keeps the few that matter, each with a line ' +
      'on why. It checks on its own every week while the app runs, and Check now looks at ' +
      'once (point at Checking to stop it); the count is what you haven’t read, and new ' +
      'papers pop it and show a notice in the corner (notices pile up until you dismiss them; a soft chime too, if you turn on ' +
      'Sound in Settings → Lookout). Each check ' +
      'also writes a briefing: the inbox reads as mail, a section per period (Check now ' +
      'inside one updates it), each with At a glance on top and a message per exploration ' +
      'headed by its briefing, then tabs for what was picked for you, the themes and ' +
      'the news. Pick a message to read it (its ✕, or picking it again, puts it away), or ⋯ to mark or delete it; tick several (or ' +
      '⌘- and Shift-click) to mark or delete them at once; drag the line between list ' +
      'and message for room; click a ' +
      'paper to open it in its exploration, or × to dismiss it for good. Pin explorations ' +
      'or papers (📌 in the rail’s ⋮ menus, or the Watching tab) to watch only those. ' +
      'How often, which ' +
      'explorations, and how many papers are in Settings → Lookout. Back after three ' +
      'days away, Welcome back recaps where you left off and what’s new.',
  },
  {
    target: '[data-tour="library-btn"]',
    title: 'Your library',
    body:
      'Bring your own material: textbooks, PDFs, web pages. The 📚 Library opens all of ' +
      'them in one place: drop in many PDFs at once, or paste a URL, and each arrives as a ' +
      'row you can cancel; re-chunk or remove one there too. Text is searched on this ' +
      'machine; only finding figures with a vision model shows it the pages it scans. Add ' +
      'a source to an exploration (its Sources ＋) to read it there: Nova searches it, cites ' +
      'passages by page, and pulls figures out of your PDFs into its answers. While a ' +
      'source embeds, the 📚 says so.',
  },
  {
    target: '[data-tour="skills-btn"]',
    title: 'Skills',
    body:
      'Tell Nova how to work with you: shorter answers, a way of framing lectures, which ' +
      'papers to lead with. Write a skill here or paste one in (Preview shows it rendered), or drop Markdown files on ' +
      'it; each is a file in a folder of your own, with a switch to turn it on or off. ' +
      "Skills shape Nova's prose and dialogue, never its research: it still searches " +
      'before it answers and cites its sources.',
  },
  {
    target: '[data-tour="known-btn"]',
    title: 'Memory',
    body:
      'One shared list of what you already know, gathered from every course’s check-offs ' +
      'and from what you tell Nova directly in chat (“I know linear algebra well”). It ' +
      'shapes how Nova explains — skipping what you’ve already got, building on it instead ' +
      '— never what it treats as true: nothing here is ever cited or used as grounding. ' +
      'Peruse it, or remove an item, on its own page.',
  },
  {
    target: '[data-tour="settings-btn"]',
    title: 'Settings',
    body:
      "The app's configuration — data providers, API keys, the citations corpus — " +
      'editable in place. Changes are validated and applied live, no restart.',
  },
  {
    target: '[data-tour="theme-btn"]',
    title: 'Light or dark',
    body:
      'Switch between light and dark mode. Your choice is remembered in this browser; ' +
      'until you make one, the default theme in Settings decides.',
  },
  {
    target: '[data-tour="help-btn"]',
    title: 'A tour of any page',
    body:
      'Click Help anywhere in the app for a tour of what’s on screen: the paper’s ' +
      'cards, the Citation Graph, the Knowledge Graph, the Reader, Criticisms, Frontier or ' +
      'Skylab. ' +
      'Settings has its own, from the ? beside its ✕.',
  },
]

/**
 * A paper thread's card home: the paper, its tools, and the way back to the
 * cards once a tool is open. Short on purpose — the graph's own tour takes
 * over the moment its card is opened.
 */
export const CARDS_TOUR: TourStep[] = [
  {
    target: '[data-tour="tool-home"]',
    title: 'One paper, several ways in',
    body:
      'Every paper you open gets a thread of its own, and lands here first: the paper ' +
      'at the top, and a card for each tool that works on it. Nothing is built until ' +
      'you open a card, so looking costs nothing.',
  },
  {
    target: '[data-tour="tool-cards"]',
    title: 'Pick a tool',
    body:
      'The Citation Graph maps the papers this one built on and the ones it spawned. The ' +
      'Knowledge Graph is a short course on the ideas you need to ' +
      'know first. The Reader is the paper itself. Criticisms gathers what later papers ' +
      'objected to in it. Frontier lists the papers that cited it recently. The glowing ' +
      'Skylab card opens your notes at this paper’s own ' +
      'folder. A paper reopens on the tool you left it on; clicking it in the ' +
      'sidebar while it is open brings you back to these cards, and so does the ↑ at the top ' +
      'of each tool. A card’s ring lights up and sweeps while its tool is still working in the background.',
  },
  {
    target: '[data-tour="tool-cards"]',
    needs: 'keyless',
    title: 'Some cards need AI',
    body:
      'The Knowledge Graph and Criticisms are written by Nova, so they stay greyed out ' +
      'until an AI model is set up: an API key, or a local Ollama server, in Settings → ' +
      'Agents → Model Providers. The Citation Graph, the Reader, Frontier and Skylab work ' +
      'without one.',
  },
  {
    target: NOVA_SPOT,
    presentIf: NOVA_PRESENT,
    title: 'Meet Nova',
    body:
      'The floating astronaut is Nova, your AI assistant! Click it to open Nova beside ' +
      'these cards or any tool: the graph, the course, the Reader. Here, ask about this ' +
      'paper, or have Nova compare it with the others you have open. Drag the astronaut ' +
      'anywhere you like; the ↺ on hover puts it back. Close Nova mid-answer and a star ' +
      'crossing its visor says it’s still thinking.',
  },
  CHAT_WITH_NOVA,
  ...NOVA_PANEL_STOPS,
]

/**
 * The Criticisms card, in the tool tours' order: the card and where its
 * criticisms come from, the briefing, the filters and the pager, then one criticism taken
 * apart (its heading, a quote, a paper's links, its scrolling quotes, the ways it was
 * addressed), then the way back, and Nova; Gather again comes after where the
 * criticisms come from, since it sits on that line. The
 * stops on the list scroll to their target and back, as the Reader's do.
 */
export const CRITICISMS_TOUR: TourStep[] = [
  {
    target: '[data-tour="criticisms"]',
    title: 'What the field objected to',
    body:
      'Not conference reviews: the weaknesses later papers found in this one, gathered from ' +
      'the sentences in which they cite it, grouped into criticisms, and set beside the ways ' +
      'papers raising them addressed them.',
  },
  {
    target: '[data-tour="criticisms-source"]',
    title: 'Where they come from',
    body:
      'This line says what was read. Usually that’s the most-cited papers that cite this ' +
      'one, which is where the field’s real answers are; for a paper outside the offline ' +
      'corpus, it’s the most recent citers instead, and the line says so.',
  },
  {
    target: '[data-tour="criticisms-again"]',
    title: 'Gather again',
    body:
      'Up here at the right, this reads the citing sentences again and regroups them, ' +
      'replacing this card. Worth it when a paper has picked up new citers since.',
  },
  {
    target: '[data-tour="criticisms-briefing"]',
    title: 'Where the critique stands',
    body:
      'Write briefing has Nova sum up the criticisms below: what the field objects to most, ' +
      'what has been addressed and at what cost, and what is still open. Each number is a ' +
      'criticism: click one to open it in full. Stop ends it mid-write. It’s written once ' +
      'and kept with the card.',
  },
  {
    target: '[data-tour="criticisms-timeline"]',
    title: 'Every criticism over the years',
    body:
      'Open the timeline for one row per criticism, from this paper to today. An orange dot ' +
      'is a paper raising it, in the year it did; a teal one also addressed it. The line ' +
      'runs on to today either way, since addressing a criticism doesn’t settle it, and is ' +
      'dashed where nothing has addressed it yet. Click a row to open that criticism in full.',
  },
  {
    target: '[data-tour="criticisms-filters"]',
    title: 'Addressed or not',
    body:
      'Show every criticism, only those some paper has addressed, or only those not yet ' +
      'addressed: the open problems.',
  },
  {
    target: '[data-tour="criticisms-pager"]',
    presentIf: '[data-tour="criticisms-pager"]',
    title: 'Page through',
    body:
      'Which criticisms you’re seeing, how many to a page, and the arrows to the next and ' +
      'previous page, as Frontier’s table has them. Type a page number in the box and press ' +
      'Enter to go straight there. The bar stays at the top as you scroll down.',
  },
  {
    target: '[data-tour="criticism-first"] h2',
    title: 'One criticism',
    body:
      'Each criticism is a numbered heading, with how many papers raise it and in which ' +
      'years, and a short summary of the objection.',
  },
  {
    target: '[data-tour="criticism-first"] blockquote',
    title: 'Every quote is real',
    body:
      'Under the summary, the quote is a citing paper’s own sentence, word for word, with ' +
      'the paper it came from beneath it.',
  },
  {
    target: '[data-tour="criticism-actions"]',
    title: 'Follow up a paper',
    body:
      'Every paper on this card works the same way. Click its title to open it in a new ' +
      'Exploration; Abstract and PDF open it outside the app; the graph button finds it on ' +
      'this paper’s Citation Graph, adding it there if the graph doesn’t draw it yet; and ' +
      '“Open in Reader” opens it in the Reader, at the quote, lit.',
  },
  {
    target: '[data-tour="criticism-quotes"]',
    title: 'More quotes',
    body:
      'Every criticism is the same size, so its quotes scroll inside it: scroll the card ' +
      'for the rest, or click anywhere on either card to open the pair in full, everything ' +
      'showing, over a darkened page. Click the dark, press Esc or the arrows in its corner to put it back.',
  },
  {
    target: '[data-tour="criticism-ways"]',
    title: 'How it was addressed',
    body:
      'Beside each criticism, the ways papers raising it addressed it: what each one does, ' +
      'how, and its trade-off where the paper or its critics state one. Addressed isn’t ' +
      'solved: each way has its own downsides, and a criticism can be met several ways and ' +
      'stay open. A dashed box means none of the papers raising it shows a way around it.',
  },
  {
    target: '[data-tour="tool-return"][data-return="reader"]',
    presentIf: '[data-tour="tool-return"][data-return="reader"]',
    title: 'Back to reading',
    body:
      'You came here from the Reader to read a criticism. This takes you back to the same ' +
      'place in the paper. Hold Shift and ' +
      'it turns into the ↑, straight up to the paper’s cards.',
  },
  {
    target: '[data-tour="tool-back"]',
    presentIf: '[data-tour="tool-back"]',
    title: 'Return to menu',
    body:
      'At the top of the criticisms, the ↑ over them takes you back up to this paper’s cards ' +
      'and its other tools. Scrolled down, it becomes “Back to top”; ' +
      'hold Shift and that is the ↑ again.',
  },
  {
    target: NOVA_SPOT,
    presentIf: NOVA_PRESENT,
    title: 'Nova, beside the criticisms',
    body:
      'The floating astronaut is Nova, your AI assistant! Click it to open Nova beside the ' +
      'criticisms, and ask about this paper or about anything its critics raised.',
  },
  CHAT_WITH_NOVA,
  ...NOVA_PANEL_STOPS,
]

/**
 * The Frontier card: the card, the window, where the list comes from, the
 * search and chips, the pager, the Columns menu, the sortable columns, one
 * citing paper, Look
 * again, the way back, and Nova.
 */
export const FRONTIER_TOUR: TourStep[] = [
  {
    target: '[data-tour="frontier"]',
    title: 'What’s new around this paper',
    body:
      'The papers that cited this one recently: where the field has taken it since. No AI ' +
      'involved: the list comes straight from the paper’s data source.',
  },
  {
    target: '[data-tour="frontier-tabs"]',
    presentIf: '[data-tour="frontier-tabs"]',
    title: 'Three tabs',
    body:
      'What’s new is the window’s papers, in a table. What’s still open is what those papers ' +
      'say they left unsolved: their limitations and future work, grouped into open questions. ' +
      'In the news is what the web said: announcements, posts, talks and coverage. The ' +
      'chevron says What’s still open follows from What’s new: it waits, greyed, while the ' +
      'papers come. In the news stands apart, past the divider. All three share the window ' +
      'below, and a tab spins while its work runs.',
  },
  {
    target: '[data-tour="frontier-window"]',
    title: 'Pick a window',
    body:
      'How far back to look: the past week, month, three months or year, ending today. ' +
      '“Custom” lets you pick your own dates, then Search. A window inside one you’ve ' +
      'already looked at shows at once.',
  },
  {
    target: '[data-tour="frontier-source"]',
    presentIf: '[data-tour="frontier-source"]',
    title: 'How many, and from where',
    body:
      'How many papers cited it in the window, and which data source said so: Semantic ' +
      'Scholar or OpenAlex, whichever this paper was opened with. On Semantic Scholar, it ' +
      'also counts the related papers: new work it recommends for the newest citers that ' +
      'doesn’t cite this paper (how many citers it asks is in Settings → Frontier). Any ' +
      'caveats about the count appear as yellow notes in the bottom-right corner: close ' +
      'one and it stays closed for this paper until Look again.',
  },
  {
    target: '[data-tour="frontier-briefing"]',
    presentIf: '[data-tour="frontier-briefing"]',
    title: 'The briefing',
    body:
      'Write briefing has Nova read these papers (up to 80: the most cited, and the related ' +
      'ones most citers recommended) and write a short summary of where the field went, ' +
      'each claim numbered to its paper, plus the few themes they fall into. Click a number ' +
      'to open that paper, or a theme to show only its papers. Stop ends it mid-write. One ' +
      'model call per window, kept for the day; click the title to fold it away.',
  },
  {
    target: '[data-tour="frontier-open"]',
    presentIf: '[data-tour="frontier-open"]',
    title: 'What’s still open',
    body:
      'Once What’s new’s papers are in, Nova reads the limitations and future-work sections of the ' +
      'window’s arXiv papers (up to 30: the most cited, and the related ones most citers ' +
      'recommended) and group what they left unsolved into a few questions. Each shows who ' +
      'raises it, newest first, in their own words; click a question to open it in full, ' +
      'with every paper’s quote, or a paper to open it. Under each quote, as on the ' +
      'Criticisms card: Abstract, PDF, “Show in Citation Graph”, and “Open in Reader”, ' +
      'at that quote. Page through them from the bar above them. ' +
      'While it works, the tab spins. One model call ' +
      'per window, kept for the day; a window inside one already found is cut from it, at ' +
      'no cost. Look again, in the window row, finds them anew.',
  },
  {
    target: '[data-tour="frontier-news"]',
    presentIf: '[data-tour="frontier-news"]',
    title: 'In the news',
    body:
      'Find news (in the window row) has Nova’s web scout search the web for news in the paper’s field inside the ' +
      'window, the paper itself, and, once a briefing is written, its themes. Only pages dated inside the window are ' +
      'kept, never a paper’s own page: those are in What’s new. Each item says when, who ' +
      'published it, what it reports and what it’s about; its title opens the page. A few ' +
      'web searches (Settings → Web scout), kept for the day.',
  },
  {
    target: '[data-tour="frontier-search"]',
    presentIf: '[data-tour="frontier-search"]',
    title: 'Search and narrow',
    body:
      'Type to find papers by title, author or venue. “On arXiv” keeps only the papers on ' +
      'arXiv, and “Surveys” only the surveys and reviews, where the data source marks them. ' +
      'When there are related papers, “Citers” keeps only the papers that cite this one, ' +
      'and “Related” only the ones that don’t.',
  },
  {
    target: '[data-tour="frontier-pager"]',
    presentIf: '[data-tour="frontier-pager"]',
    title: 'Page through',
    body:
      'How many papers you’re seeing, how many to a page, and the arrows to the next and ' +
      'previous page; the double arrows jump to the first and last. Type a page number in ' +
      'the box and press Enter to go straight there. The bar and the column names stay at ' +
      'the top as you scroll down.',
  },
  {
    target: '[data-tour="frontier-columns"]',
    presentIf: '[data-tour="frontier-columns"]',
    title: 'Your columns',
    body:
      'Hide or show columns here, or put their widths back. Drag the right edge of any ' +
      'column’s name, Paper’s too, to make it wider or narrower, as in a spreadsheet; ' +
      'double-click the edge for its usual width. Your columns stay as you left them on ' +
      'every paper’s Frontier card.',
  },
  {
    target: '[data-tour="frontier-auto"]',
    presentIf: '[data-tour="frontier-auto"]',
    title: 'Auto-summarize',
    body:
      'A paper without a TL;DR has a Summarize button, which writes one from its abstract: ' +
      'one model call per paper, once, kept for good, marked with a spark. On, this ' +
      'presses it for every such paper on the page. Hiding the TL;DR column asks for none ' +
      'at all.',
  },
  {
    target: '[data-tour="frontier-sort"]',
    presentIf: '[data-tour="frontier-sort"]',
    title: 'Sort by a column',
    body:
      'Click Date, Paper, Venue or Cites to sort by it, and again to reverse. By date, the ' +
      'papers fall into sections: this week, last week, then by month. Most cited first shows ' +
      'what the field has already picked up, though a brand-new paper has had little time to ' +
      'be cited.',
  },
  {
    target: '[data-tour="frontier-first"]',
    presentIf: '[data-tour="frontier-first"]',
    title: 'One paper',
    body:
      'The dots say what kind: green cites this paper, hot pink is related without citing ' +
      'it (hover it for how many citers it came from), then blue if it’s on arXiv and ' +
      'orange if it’s a survey. The chips above wear the same dots. ' +
      'When it came out, who wrote it, where, and how often it’s been cited, with its ' +
      'one-line TL;DR (Semantic Scholar’s own, or one written from its abstract, marked ' +
      'with a spark). Click the ' +
      'title to open it as its own thread, on its card home; Abstract and PDF under it open ' +
      'its abstract page or PDF.',
  },
  {
    target: '[data-tour="frontier-again"]',
    presentIf: '[data-tour="frontier-again"]',
    title: 'Look again',
    body:
      'The list is saved for a day. This asks the data source again now, for papers added ' +
      'since.',
  },
  {
    target: '[data-tour="tool-back"]',
    presentIf: '[data-tour="tool-back"]',
    title: 'Return to menu',
    body:
      'At the top of the list, the ↑ over it takes you back up to this paper’s cards and ' +
      'its other tools. Scrolled down, it becomes “Back to top”; ' +
      'hold Shift and that is the ↑ again.',
  },
  {
    target: NOVA_SPOT,
    presentIf: NOVA_PRESENT,
    title: 'Nova, beside what’s new',
    body:
      'The floating astronaut is Nova, your AI assistant! Click it to open Nova beside the ' +
      'list, and ask about this paper or the work that followed it.',
  },
  CHAT_WITH_NOVA,
  ...NOVA_PANEL_STOPS,
]

/**
 * The knowledge network: the graph (click, double-click), the legend, the
 * course controls, the find bar, and the lesson panel.
 */
/** Where Skylab's tree stops stage the file tree, and judge presence by:
 *  the tree only exists unfolded, so a staged stop is judged by Skylab. */
const SKYLAB_PRESENT = '[data-tour="skylab"]'

/**
 * Skylab (v9.17.0; reorganized v9.49.0): what it is, its files (on the
 * Jupyter server since v10.25.0, the tree), writing a note, running a notebook,
 * then Nova in it: what Nova sees, the docked panel's own stops, and last
 * the run-mode switch (Patrick: at the very end). The tree's stops stage `'skylab-tree'`, which
 * shows a folded tree only while they're on screen (Patrick, 2026-12-14).
 */
export const SKYLAB_TOUR: TourStep[] = [
  {
    target: SKYLAB_PRESENT,
    title: 'Skylab, your notes and code',
    body:
      'Skylab is one place for your notes and Python notebooks, kept as files on your ' +
      'Jupyter server (Settings → Skylab). The sidebar’s beaker opens it at the top; a paper’s Skylab ' +
      'card opens it at that paper’s folder. ✕ at the top right puts you back where you were.',
  },
  {
    target: '[data-tour="skylab-root"]',
    title: 'Where the files are',
    body:
      'The path above the page shows where you are; its first part is the Jupyter server. ' +
      'Open the files in JupyterLab there too: notes added or moved there show up when you ' +
      'come back to the app. Settings → Skylab changes which server.',
  },
  {
    target: '[data-tour="skylab-tree"]',
    stage: 'skylab-tree',
    presentIf: SKYLAB_PRESENT,
    title: 'Your files',
    body:
      'Each exploration has a folder, and each paper you opened Skylab from has one inside ' +
      'it. Click a note to open it, and click it again (or a folder) to close it. Drag a note ' +
      'or folder onto a folder to move it there, or onto empty space for the top; hold over a ' +
      'closed folder to open it. A folder’s + makes a note, notebook or folder inside it: a ' +
      'note is Markdown, and a notebook mixes Python cells that run with Markdown cells, ' +
      'saved as an .ipynb that Jupyter and VS Code open too. ⋮ on a row renames or deletes ' +
      'it; deleting is the server’s, into its trash where it keeps one. ' +
      '⌘-click picks several rows and ⇧-click a run of them; drag them to move them ' +
      'together, or right-click to copy, paste or delete them (⌘C and ⌘V work too). ' +
      'Drag the panel’s edge to resize it; ' +
      '« at its foot folds it away and » brings it back; folded, the folder at its top ' +
      'opens the files in a window beside it.',
  },
  {
    target: '[data-tour="skylab-note"]',
    title: 'Write in Markdown',
    body:
      'Notes are Markdown, with $x^2$ for inline math and $$…$$ for a display equation, ' +
      'rendered beside you as you type (Preview hides it). They save on their own a moment ' +
      'after you stop. If a note changes in another editor while it is open here, Skylab ' +
      'asks which version to keep rather than overwriting it. Highlight anything in a note ' +
      'or notebook, its text, a line of code or an output, for Explain, Simplify or Chat ' +
      'with Nova.',
  },
  {
    target: '[data-tour="skylab-note"]',
    title: 'Run a notebook',
    body:
      'Shift+Enter runs a cell and moves on; Run all goes top to bottom and stops at an ' +
      'error. Cells run on the Jupyter server, in its Python; %pip install adds anything ' +
      'it lacks (the kernel image comes with numpy, matplotlib and pandas). A run keeps going ' +
      'when you leave the notebook: a spinner beside it in the files, Running… on Skylab in ' +
      'the sidebar and on its paper’s Skylab card. Its variables stay until you close the ' +
      'app’s tab. Broken code is underlined as you type, suggestions come from your live ' +
      'variables, and hovering a name shows its docs. Undo and Redo (the circular arrows, or ' +
      'Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z) take back the last change anywhere in the notebook, ' +
      'a deleted cell included.',
  },
  {
    target: NOVA_SPOT,
    presentIf: NOVA_PRESENT,
    title: 'Nova, beside your notebook',
    body:
      'Click Nova to ask: the large one while nothing is open, the astronaut in the corner ' +
      'beside a file. Nova reads the note or notebook as it stands on screen, and the paper whose folder it ' +
      'sits in. Ask why a cell fails or how a step of the paper becomes code; under an error, ' +
      'Fix with Nova asks for you. Sections and equations it names open in the paper’s Reader.',
  },
  CHAT_WITH_NOVA,
  ...NOVA_PANEL_STOPS,
  {
    target: '[data-tour="skylab-run-mode"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Execution Modes',
    body:
      'In a notebook, this switch says how far Nova goes. Accept edits (the default): the ' +
      'changes it writes, code and the Markdown that explains it, wait in the file in red ' +
      'and green until you Accept or Reject them, there or under its answer, and nothing ' +
      'runs until you run it. Autonomous: Nova edits and runs the notebook itself, within a ' +
      'budget you set here, and when it’s done, Keep all or Revert all decides what stays ' +
      '(the cells it changed wear a purple edge until then). Shift+Tab in the question box ' +
      'switches too. Its code runs where your notebooks do, on your Jupyter server.',
  },
]

export const KNOWLEDGE_TOUR: TourStep[] = [
  {
    target: '[data-tour="knowledge"]',
    title: 'Click on a node for its lesson',
    body:
      'The paper sits in gold, every violet node is a ' +
      'concept it needs, and arrows point from an item to what it needs (a concept two ' +
      'items both need is one node with two arrows into it). Click a node to open its ' +
      'lesson in a panel beside the graph; click it again, or press Esc, to close it ' +
      '(Settings → Graphs → Knowledge Graph can have each new item’s lesson written before ' +
      'you click). While it’s open its links stay lit: point at a lit node to see its links in turn. ' +
      'Double-click a node to break it down into what it needs, as deep as you like. ' +
      'A paper starts with the concepts it needs, a book from your library with its own ' +
      'chapters and sections, in amber, all at once (muted until written); break down a ' +
      'section with none inside it for the concepts it needs. The course controls switch ' +
      'between the two.',
  },
  {
    target: '[data-tour="lesson-pane"]',
    stage: 'lesson',
    title: 'The lesson',
    body:
      'What the item is, why the course needs it, and its lesson: written for this course ' +
      'when you ask, with “Write the lesson” or by arriving through “Next lesson”, and kept ' +
      'after that. When your library covers the ' +
      'concept, the lesson builds on it, and a provenance line under it shows which passages. ' +
      'A section’s is a summary of the whole section with its own figures, and its line opens ' +
      'the Reader there; the ⋮ menu has the tutor teach it instead. ' +
      'While it’s being written, “■ Stop writing” at the bottom stops it.',
  },
  {
    target: '[data-tour="lesson-pin"]',
    stage: 'lesson',
    title: 'Pin it in place',
    body:
      'The pin holds this node where it is, so the layout leaves it there. Dragging a node ' +
      'pins it too. Click the pin again to let it drift.',
  },
  {
    target: '[data-tour="lesson-known"]',
    stage: 'lesson',
    title: 'Already know it?',
    body:
      'Press the 🤔 to light the 💡: known, the course skips it, and everything beneath it ' +
      'too. Press it again to bring the lesson back.',
  },
  {
    target: '[data-tour="lesson-more"]',
    stage: 'lesson',
    title: 'More options',
    body:
      '“Rewrite this lesson” writes a finished lesson again. “Hide this node” takes it ' +
      'off the course with whatever only it needed, and “Unhide” on the item above brings ' +
      'it back. “Delete permanently” is for good, and “Break it down again” asks for a ' +
      'fresh breakdown; both ask first.',
  },
  {
    target: '[data-tour="lesson-connections"]',
    stage: 'lesson',
    title: 'Its links',
    body:
      'What this item builds toward and what it combines, a click away from their own ' +
      'lessons. The card folds away when you don’t need it.',
  },
  {
    target: '[data-tour="lesson-body"]',
    stage: 'lesson',
    title: 'Highlight a passage',
    body:
      'A lesson opens on a picture of the idea itself when Nova finds one, with a few more ' +
      'from your library, the paper or the web, each credited and described (click one to ' +
      'enlarge it). With a YouTube key in Settings, it ends with a video or two that teach ' +
      'the idea (a section’s waits for “Find YouTube Videos”). While it’s written, a line says what Nova is doing, and “Quick ' +
      'response” skips the pictures to have it now. Select a word or passage in a finished ' +
      'lesson for a small menu: “Explain” asks Nova about it, “Simplify” asks for it in ' +
      'plain words, “Expand” adds the idea it names as a new concept this item needs (Nova ' +
      'judges it first: a stray word or half a sentence adds nothing, and a card on the ' +
      'graph says why), and ' +
      '“Chat” opens Nova with the passage attached to its bar. The concepts Nova’s answer ' +
      'draws on light up on the graph; click the answer to light them again.',
  },
  {
    target: '[data-tour="lesson-foot"]',
    stage: 'lesson',
    title: 'See it, go deeper, or go on',
    body:
      '“✦ Show me” has Nova draw this concept as an interactive visual you can play with, ' +
      'from its lesson, right in the lesson (⤢ for full screen): ask it for changes in the ' +
      'box at its foot (the button that asked stops it), and step between versions on its ' +
      'bar. It draws in the background, ' +
      'so start several and move on: the node wears the dashed ring meanwhile, and the ' +
      'version on screen is kept with the course. ✦ in the corner of one of the lesson’s ' +
      'figures has Nova rebuild that figure instead, in the chat. “+ Break it down” adds what this ' +
      'item needs to the graph (as double-clicking its node does), and “Next lesson ›” goes ' +
      'on in the course’s order.',
  },
  {
    target: '[data-tour="knowledge"]',
    title: 'Synthesize multiple lessons',
    body:
      'Shift-click nodes, or hold Alt and drag a box around them, to pick several. Then ' +
      '“◆ Synthesize” (two or more concepts or syntheses) adds a lesson on how they ' +
      'combine, taught just before what they build toward; “✓ I know these” checks them ' +
      'all off; “Rewrite” writes their lessons from scratch, a few at a time; “■ Stop” ' +
      'stops any of their lessons still being written; “Unpin” lets go of any you had pinned; and Delete hides ' +
      'them, with whatever only they needed: the bar stays, still working on them, with “Unhide”. While they’re ' +
      'picked, Nova grounds its answers in their lessons. A node with part ' +
      'of its breakdown hidden wears a red count: double-click it to bring them back.',
  },
  {
    target: '[data-tour="knowledge-legend"]',
    title: 'Reading the graph',
    body:
      'The legend names it all: the paper, its sections when it was broken down by its ' +
      'contents, concepts, the “depends on” arrow, and a ' +
      'concept’s states — a muted violet and new until its lesson is written or you break it ' +
      'down, then violet (a section likewise muted amber until opened, then amber), and ' +
      'green once you know it. Zoomed out, only the paper and the item you have open ' +
      'are named; zoom in to name them all, or point at any node for its name.',
  },
  {
    target: '[data-tour="knowledge-help"]',
    title: 'Hints and Tips',
    body: 'This ⓘ at the bottom of the graph lists several graph features whenever you need them.',
    bullets: [
      'Click a node for its lesson',
      'Double-click a node to break it down',
      'Drag a node to pin it',
      'Drag any selected node to move the whole selection with it',
      '⇧ Shift-click or ⌥ alt-drag to select several',
      'Drag to pan, scroll to zoom',
      'Esc clears the selection and highlights; again, it closes the lesson',
    ],
  },
  {
    target: '[data-tour="knowledge-find"]',
    title: 'Find a concept',
    body:
      'Type part of a name to spotlight the concepts that match; the rest dim. Enter (or ' +
      '“select”) picks every match, ready to check off with “✓ I know these”. Esc or ✕ ' +
      'clears the find.',
  },
  {
    target: '[data-tour="knowledge-controls"]',
    stage: 'controls',
    title: 'The course controls',
    body:
      'These controls break the paper down by its Concepts or its Contents (its own ' +
      'chapters and sections, for a document that has them; switching back and forth ' +
      'loses nothing), and switch the course between a Graph, where lessons’ pictures float ' +
      'beside their nodes in speech bubbles (up to 7 in view, the most important ' +
      'first, more as you zoom in; Image bubbles shows all or none instead), and a Pyramid: ' +
      'foundations at the bottom, the paper on top, an arrow up its side from Foundational to ' +
      'Advanced (Nova ranks the concepts, and Next lesson takes the most foundational first; ' +
      'Order switches to a Tree, each item just under what needs it, as Contents always is), ' +
      'each item a card with its lesson’s ' +
      'image and a one-line summary (the chevrons in its corner show the rest), and whatever your ' +
      'check-offs let you ' +
      'skip faded. They also hold ' +
      'Release (unpin the nodes you dragged), Fit (the whole course in view) and Clear ' +
      '(drop a selection).',
  },
  {
    target: '[data-tour="tool-return"][data-return="reader"]',
    presentIf: '[data-tour="tool-return"][data-return="reader"]',
    title: 'Back to reading',
    body:
      'You came here from the Reader to read a lesson. This takes you back to the same ' +
      'place in the paper. Hold Shift and ' +
      'it turns into the ↑, straight up to the paper’s cards.',
  },
  {
    target: '[data-tour="tool-back"]',
    presentIf: '[data-tour="tool-back"]',
    title: 'Return to menu',
    body:
      'The ↑ at the top takes you back up to this paper’s cards and its other tools; the ' +
      'course stays as you left it, lessons and check-offs included.',
  },
  {
    target: NOVA_SPOT,
    presentIf: NOVA_PRESENT,
    title: 'Nova, beside the course',
    body:
      'The floating astronaut is Nova: your AI assistant! Click to open Nova beside the course. Nova reads the whole course: every concept, ' +
      'what each needs, what you have checked off, and the lessons written so far. Ask what a ' +
      'concept means, how two connect, or what to study next.',
  },
  CHAT_WITH_NOVA,
  ...NOVA_PANEL_STOPS,
]

/**
 * The Reader: the paper first, with what sits on it (Give Lecture On Paper,
 * the margin notes from the Knowledge Graph and Criticisms when there are
 * some), then reading it (citations, the highlight menu, ⌥-drag boxes), then
 * the controls (contents, Text or PDF), the way back, and Nova.
 */
export const READER_TOUR: TourStep[] = [
  {
    target: '[data-tour="reader-page"]',
    title: 'The paper itself',
    body:
      'This is the paper’s own text, from arXiv’s HTML render, with its equations typeset ' +
      'and its figures and tables in place. A figure or equation number jumps to that ' +
      'figure or equation, and a small raised number opens its footnote in place.',
  },
  {
    target: '[data-tour="reader-lecture"]',
    presentIf: '[data-tour="reader-lecture"]',
    title: 'Give Lecture On Paper',
    body:
      'A lecture on the whole paper, from Nova: the paper taught step by step in its own ' +
      'order, each step lit in the paper as you go. Back and Next on the step you’re on, ' +
      'or click any step. In the PDF it sits in the margin by the title. Asking Nova for ' +
      'a lecture does the same.',
  },
  {
    target: '[data-tour="reader-notes"]',
    presentIf: '[data-tour="reader-notes"]',
    title: 'Notes from your Knowledge Graph',
    body:
      'Once you’ve started this paper’s Knowledge Graph course, each section shows the ' +
      'concepts from it that the section builds on, a ✓ on the ones you know. Click one for ' +
      'why the paper needs it, the start of its lesson, and a check-off; “Read lesson in ' +
      'Knowledge Graph” takes you to the whole lesson there, and “Back to reading” there ' +
      'brings you back to your place in the paper.',
  },
  {
    target: '[data-tour="reader-criticisms"]',
    presentIf: '[data-tour="reader-criticisms"]',
    title: 'Notes from Criticisms',
    body:
      'Once this paper’s Criticisms card has been gathered, a criticism the field raised ' +
      'about something the paper says or does is noted beside that passage, by its number. ' +
      'Hover the note to light the passage, which stays lit while a criticism’s card is ' +
      'open; click a criticism for its summary and a quote ' +
      'from the paper that raised it. “Read in Criticisms” opens the card at it, and “Back ' +
      'to reading” there brings you back here.',
  },
  {
    // The first citation in the text, scrolled into view on arrival (Tour
    // does that for every target); a paper without any skips the stop.
    target: '[data-tour="reader-page"] .reader-cite',
    title: 'Citations you can open',
    body:
      'Hover a citation like this one to see the paper it cites, and click it to keep that ' +
      'card open. From there you can open the paper, read it, find it in the Citation ' +
      'Graph, or go to its entry in the references. Entries in the references open the ' +
      'same card when clicked.',
  },
  {
    target: '[data-tour="reader-page"]',
    needs: 'nova',
    title: 'Highlight a passage',
    body:
      'Select a word, a sentence or an equation and a small menu appears over it. ' +
      '“Explain” asks Nova what it means, “Simplify” asks for it in plain words, and ' +
      '“Chat” opens Nova with the passage attached to its bar, so you can ask anything ' +
      'about it.',
  },
  {
    target: '[data-tour="reader-page"]',
    needs: 'nova',
    title: 'Box what won’t select',
    body:
      'A figure, a whole equation or a table won’t select as text, so hold ⌥ (Alt) and ' +
      'drag a box over it instead. The same menu appears, and Nova sees what you boxed: ' +
      'a picture of it in the PDF, or its LaTeX and images in the text. Over a figure, ' +
      'the menu leads with ✦: Nova rebuilds it as an interactive visual in the chat. A ' +
      'captioned figure has its own ✦ in its corner, in the PDF and the text alike, which ' +
      'does the same without a box.',
  },
  {
    target: '[data-tour="reader-contents"]',
    stage: 'contents',
    presentIf: '[data-tour="reader-contents"]',
    title: 'Contents',
    body:
      'The sections, following along as you read. Click one to go straight there; the ' +
      'arrow beside a section shows or hides its subsections. Drag ' +
      'the panel’s right edge to resize it. The bump on that edge folds it away to a thin ' +
      'line at the left (so does dragging it narrow enough); the line’s bump brings it back.',
  },
  {
    target: '[data-tour="reader-view-switch"]',
    presentIf: '[data-tour="reader-view-switch"]',
    title: 'Text or PDF',
    body:
      'Switch between the paper’s text (lines: typeset equations, live citations) and its ' +
      'PDF (the page: the original layout). The choice is remembered for this paper, and a ' +
      'paper with no text opens as its PDF. In the PDF, type a page in the box to go to it; ' +
      'the › beside it unfolds the zoom (− and +, the percentage back to fitting the width) ' +
      'and 📎, which reads your own copy of the PDF instead (for a paywalled paper, or a ' +
      'better scan; it stays out of your library unless you add it). The ⓘ at its end sums ' +
      'up the controls.',
  },
  {
    target: '[data-tour="tool-back"]',
    presentIf: '[data-tour="tool-back"]',
    title: 'Return to menu',
    body:
      'At the top of the paper, the ↑ over it takes you back up to this paper’s cards and ' +
      'its other tools. Scrolled down, it becomes “Back to top”, which takes you back to ' +
      'the paper’s start; hold Shift and that is the ↑ again. Over a book or PDF from your library the ↑ stays, however far ' +
      'down you are.',
  },
  {
    target: NOVA_SPOT,
    presentIf: NOVA_PRESENT,
    title: 'Nova, beside the paper',
    body:
      'Click the astronaut to open Nova beside the paper. Nova reads the paper, starting ' +
      'with the section you’re in, and searches your library and the web only when a ' +
      'question reaches past it. It works on the text and the PDF alike.',
  },
  CHAT_WITH_NOVA,
  {
    target: '[data-tour="assistant-panel"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Quotes you can trace',
    body:
      'The paper’s words Nova quotes light up in the paper. Click an answer, or one of ' +
      'its quotes, to go there, and press Esc to put the light out.',
  },
  ...NOVA_PANEL_STOPS,
]

/**
 * The graph-tools tour (reordered with Patrick, v9.81.0, as the Knowledge
 * Graph's was): the click on a paper, then the detail panel that click opens
 * (a whole-panel overview stop, then its sections), then what's always on
 * the canvas — legend, the bottom-center help ⓘ, find — then the folded
 * controls panel walked top to bottom, the way out, and Nova last: the
 * astronaut that opens it, its chat, and the ask bar's lecture stops, ending
 * where the reader types. Until v9.81.0 the detail panel came last of all,
 * twenty-odd cards after the click that opens it.
 *
 * It used to open on a lecture grid at the top of the panel. That grid became
 * one button in v7.17.0, was folded behind a caret in v7.10.0, became a
 * `/lecture` command in v7.21.0 — which also deleted the panel's folding
 * sections entirely, so every teacher stop now hangs off the composer — and
 * became plain words in v7.23.0, when the command went.
 * (Find used to open the tour — a leftover from its top-right era; starting on
 * a tiny corner button read as a diagonal jump.)
 * The steps inside the controls panel stage `'controls'` so a
 * collapsed panel expands under the walk; the year/citation stops carry their
 * own target as `presentIf` — an existence check, which the collapsed panel's
 * `hidden` (still-in-DOM) body passes whenever the graph's data earns those
 * sliders at all. `'assistant'` does a narrower job for the teacher: it opens
 * the panel, and that is all it has to do now that nothing in there folds.
 */
export const GRAPH_TOUR: TourStep[] = [
  {
    target: '[data-tour="graph"]',
    title: 'Click on a paper to open it',
    body:
      'The seed paper sits in gold; blue papers are the ones it cites and green the ones ' +
      'that cite it (in Force, references gather to the left and citers to the right). ' +
      'The bigger a paper’s circle, the more often it has been cited. ' +
      'Click a paper to centre it and open its detail panel; while it’s open, everything ' +
      'it’s linked to stays lit and the rest dims, so point at a lit paper to see its ' +
      'links in turn. Click it again, or press Esc, to let go. Double-click a paper to ' +
      're-seed the whole map on it, and drag one to pin it where you drop it.',
  },
  {
    target: '[data-tour="details"]',
    stage: 'details',
    title: 'The paper detail panel',
    body:
      'Everything about the selected paper lives here: its TL;DR and abstract, links ' +
      'out, how it’s classified, community code, and the paper’s own figures. ' +
      'Click any paper on the map to open it — the next stops walk each part.',
  },
  {
    target: '[data-tour="detail-pin"]',
    stage: 'details',
    title: 'Pin it in place',
    body:
      'The pin holds this paper where it is, so the layout leaves it there. ' +
      'Click it again to let it drift.',
  },
  {
    target: '[data-tour="detail-more"]',
    stage: 'details',
    title: 'Jump off from here',
    body:
      'Up in the corner, ⋮ lists the ways out from this paper. Abstract ↗ and PDF ↗ sit ' +
      'under its summary. On any ' +
      'paper but the seed, the menu’s “Add its references” or “Add its citers” brings all ' +
      'its references, or its citers ' +
      'picked the way the seed’s are, to this map and moves the paper, now pink, out with ' +
      'them: in Force, a cluster of its ' +
      'own laid out like the seed’s (references left, citers right), with the papers it ' +
      'shares with the seed sitting in between; in Timeline, a stream above the seed’s. ' +
      'The view refits to show where they went. A hop that has run wears a green ✓; ' +
      'click it again to take those papers back off. “Explore in a new thread” opens a ' +
      'new map with it as the seed.',
  },
  {
    target: '[data-tour="detail-summary"]',
    stage: 'details',
    title: 'TL;DR & abstract',
    body:
      'A paper opens on its TL;DR when it has one — Semantic Scholar’s own, or one ' +
      'written earlier — with the full abstract a click away. When the TL;DR tab shows ' +
      'a ✦, clicking it asks Claude to write one. That happens once, and the summary ' +
      'is remembered for good. Math renders properly, subscripts and all.',
  },
  {
    target: '[data-tour="detail-tags"]',
    stage: 'details',
    title: 'Field tags',
    body:
      'How the paper is classified, labeled by who says so — arXiv’s own categories and ' +
      'the data provider’s field-of-study tags, each in its own section.',
  },
  {
    target: '[data-tour="detail-code"]',
    stage: 'details',
    title: 'Code & artifacts',
    body:
      'What the community built on this paper, via Hugging Face Papers: the linked ' +
      'GitHub repo (with stars) and the top models, datasets, and Spaces.',
  },
  {
    target: '[data-tour="detail-figures"]',
    stage: 'details',
    title: 'The paper’s own figures',
    body:
      'Real figures pulled from the paper itself, captions included (click one to ' +
      'enlarge). Journal papers get theirs mined straight from the open-access PDF — ' +
      'tables and algorithm boxes included. Nova can pull these same figures ' +
      'into its answers.',
  },
  {
    target: '[data-tour="legend"]',
    title: 'Reading the graph',
    body:
      'The legend names the colours: the seed in gold, references in blue, citations in ' +
      'green. Every node but the seed is sized by how often its paper has been cited: ' +
      'the bigger the circle, the more cited the paper. More entries appear only when they apply: the orange ring of a survey, pink ' +
      'for a paper you’ve expanded, and a dotted ring for a paper in Nova’s scope that ' +
      'your filters would otherwise hide. Point at References or Citations for what ' +
      'their edges mean.',
  },
  {
    target: '[data-tour="graph-help"]',
    title: 'Hints and Tips',
    body: 'This ⓘ at the bottom of the graph lists several graph features whenever you need them.',
    bullets: [
      'Click a paper to focus it; click again to let go',
      'Double-click a paper to explore it',
      'Drag a paper to pin it',
      '⌥ Alt-drag a box, or ⇧ shift-click, to add papers to Nova’s scope',
      'Drag any ringed paper to move the whole selection with it',
      'Esc clears every highlight',
    ],
  },
  {
    target: '[data-tour="find"]',
    title: 'Find a paper on screen',
    body:
      'Click the 🔍 and type part of a title or author. The matching papers light up ' +
      'and everything else dims — all on your screen, nothing is fetched. Pressing ' +
      'Enter (or “select” in the find bar) adds every match to Nova’s ' +
      'scope. Esc or ✕ clears the find and tucks it away. This only searches what is ' +
      'already drawn — to pull NEW papers in, expand a paper from its detail panel, or ' +
      'ask in the chat bar in Nova’s panel.',
  },
  {
    target: '[data-tour="controls-head"]',
    title: 'The controls panel',
    body:
      'Everything that declutters the map lives behind this sliders button. It starts ' +
      'folded away so the canvas is yours — click it to open the panel, and click the ' +
      'panel’s header to fold it back. The next stops walk through what’s inside.',
  },
  {
    target: '[data-tour="layout"]',
    stage: 'controls',
    title: 'Two layouts',
    body:
      'Force lets connections cluster the papers; Timeline pins every paper to its ' +
      'publication date, oldest on the left. Switching layouts releases any pinned nodes.',
  },
  {
    target: '[data-tour="relations"]',
    stage: 'controls',
    title: 'Relation filters',
    body:
      'Each chip shows or hides nodes of the matching color. Gold marks the seed paper; ' +
      'hide it to focus the lecture on related papers. Blue marks papers the seed paper ' +
      'cites, and green marks papers that cite it. Use the sliders below to filter by ' +
      'publication year and citation count. The Surveys chip adds orange rings around ' +
      'survey and review papers, which provide broader overviews of the field.',
  },
  {
    target: '[data-tour="relations"]',
    stage: 'controls',
    // Only while the build is user-sized — Settings ▸ Graphs ▸ Citation Graph with automatic
    // sizing switched off, which is what grows a slider under each chip. An
    // adaptive graph has none, so the step stays out of the way.
    presentIf: '.rel-cap-slider',
    title: 'How many of each',
    body:
      "Because you've turned off automatic sizing, the graph ships everything it can " +
      'and each chip now heads a count slider. Drag one to keep only that many of that ' +
      'relation, most-cited first — a display trim, so widening it back costs no ' +
      'rebuild. Turn automatic sizing back on in Settings ▸ Graphs ▸ Citation Graph and the app ' +
      'picks these numbers per paper instead.',
  },
  {
    target: '[data-tour="links"]',
    stage: 'controls',
    // Force only: Timeline doesn't render the button, so the stop is skipped
    // rather than flashing up and being dropped when its target never appears.
    presentIf: '[data-tour="links"]',
    title: 'Interconnected links',
    body:
      'The map draws each paper’s link to the seed. The “Interconnect” chip links up the papers ' +
      'on screen too, the way Connected Papers does: the seed stays at the centre and ' +
      'papers that cite each other pull together around it. A citer’s links draw green, ' +
      'a reference’s blue, and they follow the graph as it grows. Force layout only: ' +
      'Timeline keeps its papers in date order.',
  },
  {
    target: '[data-tour="years"]',
    stage: 'controls',
    presentIf: '[data-tour="years"]',
    title: 'Year window',
    body:
      'Drag the two knobs to keep only papers published inside a span — in Timeline the ' +
      'view zooms into those years.',
  },
  {
    target: '[data-tour="citations"]',
    stage: 'controls',
    presentIf: '[data-tour="citations"]',
    title: 'Citation window',
    body:
      'Bound how cited the visible papers are (a log scale, so the knobs stay useful next ' +
      'to a mega-paper). Trim the long tail, or hide the giants to see what’s underneath.',
  },
  {
    target: '[data-tour="actions"]',
    stage: 'controls',
    title: 'Release · Fit · Refresh · Clear',
    body:
      'Release unpins every node you dragged and re-settles a drifted layout — without ' +
      'moving your zoom. Fit re-centers the whole graph. Refresh rebuilds this ' +
      'paper’s neighborhood fresh from the data provider. Clear drops every highlight ' +
      'at once — your hand-picked papers and Nova’s glow alike (Esc does the ' +
      'same).',
  },
  {
    target: '[data-tour="tool-return"][data-return="reader"]',
    presentIf: '[data-tour="tool-return"][data-return="reader"]',
    title: 'Back to reading',
    body:
      'You came here from the Reader, to read a lesson or to see a cited paper on the ' +
      'graph. This takes you back to the same place in the paper. Hold Shift and ' +
      'it turns into the ↑, straight up to the paper’s cards.',
  },
  {
    target: '[data-tour="tool-return"][data-return="reviews"]',
    presentIf: '[data-tour="tool-return"][data-return="reviews"]',
    title: 'Back to Criticisms',
    body:
      'You came here from Criticisms to see a citing paper. This takes you back to the ' +
      'same place in the criticisms. Hold Shift and ' +
      'it turns into the ↑, straight up to the paper’s cards.',
  },
  {
    target: '[data-tour="tool-back"]',
    presentIf: '[data-tour="tool-back"]',
    title: 'Return to menu',
    body:
      'The ↑ at the top takes you back up to this paper’s cards and its other tools; the ' +
      'graph stays as you left it.',
  },
  {
    target: NOVA_SPOT,
    presentIf: NOVA_PRESENT,
    title: 'Nova, beside the graph',
    body:
      'Click the astronaut to open Nova beside the graph. Here it answers over what’s on ' +
      'screen: the papers you’ve hand-picked, or every visible paper when you haven’t ' +
      'picked any. It reads them in full and follows their citations; papers it finds ' +
      'join the map beside the paper they came from.',
  },
  CHAT_WITH_NOVA,
  {
    target: '[data-tour="assistant-panel"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Answers you can trace',
    body:
      'Answers come back with numbered citations: click one to light its paper on the ' + 'graph.',
  },
  ...NOVA_PANEL_STOPS,
  {
    target: '[data-tour="ask"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Ask to be taught, not answered',
    body:
      'Ask for a lecture in the same bar, such as “lecture me on these” or “what’s the ' +
      'story here?”, and Nova narrates the papers on screen instead of answering. Each ' +
      'reply where Nova had to guess says whether it answered or lectured, and offers ' +
      'the other in one click, so a wrong guess costs nothing.',
  },
  {
    target: '[data-tour="ask"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Choose what it covers',
    body:
      'The graph decides what a lecture is about. Filter to the references for how the ' +
      'field arrived here, or keep only recent work for the current frontier. Alt-drag ' +
      'a cluster and Nova narrates just those papers. Scope it to a single paper and it ' +
      'teaches that one, chapter by chapter.',
  },
  {
    target: '[data-tour="ask"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'Or name the papers',
    body:
      'Say which papers in the message itself: “the references”, “the seed”, “the ' +
      'Bekenstein paper and Hawking 1975”, “the whole graph”, “the papers between 2016 ' +
      'and 2017”. Those become the selection, drawn even if a filter hides them. ' +
      'Questions scope the same way, and each reply says what it covered.',
  },
  {
    target: '[data-tour="assistant-panel"]',
    stage: 'assistant',
    presentIf: NOVA_PRESENT,
    title: 'As the lecture plays',
    body:
      'Say “history” and Nova walks the papers oldest to newest; otherwise it groups ' +
      'them by theme. Each paper lights up on the map as its part of the story arrives, ' +
      'and the lecture reads as a reply in the chat. When it finishes, every paper it ' +
      'covered stays lit. Click a part to light just its papers, then ← and → step ' +
      'through the rest.',
  },
]

/** Every staged settings step's presence proxy: the nav is always there. */
const SETTINGS_NAV = '[data-tour="settings-nav"]'

/** The settings modal's tour. Stages are `<section>` or `<section>/<page>`,
 *  which `SettingsModal` turns into a nav click before the step is measured. */
export const SETTINGS_TOUR: TourStep[] = [
  {
    target: '[data-tour="settings-search"]',
    title: 'Find any setting',
    body:
      'Type here and the sidebar narrows to the sections with a match while the pane ' +
      'shows only the matching rows — it reaches individual settings, wherever they live, ' +
      'including ones tucked away on a sub-page.',
  },
  {
    target: SETTINGS_NAV,
    title: 'The sections',
    body:
      'General, Graphs, Frontier, Lookout, Data Providers, Agents, Library and ' +
      'Skylab. Nearly everything here is one ' +
      'config file, edited in place: change something and a Save bar appears at the ' +
      'bottom; nothing touches the file until you press Save, and a saved change applies ' +
      'to the running app without a restart. The few kept in this browser instead wait ' +
      'for Save too.',
  },
  {
    target: '[data-tour="settings-location"]',
    title: 'Which config file',
    body:
      'The file every setting reads from and saves to. Type a path or browse with 📁, then ' +
      'Save to switch — handy for keeping one file per machine or per experiment. Discard ' +
      'puts the current file back.',
    stage: 'general',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-adaptive"]',
    title: 'Graph size',
    body:
      'Left on, Curious Astronaut sizes each graph from the seed’s own citation pool. Turn it off to ' +
      'set the band shape yourself. These live in this browser, not the file, and apply as ' +
      'you change them — the current graph rebuilds when you close settings.',
    stage: 'graph/citation',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-auto-tutor"]',
    title: 'Lessons, ready when you are',
    body:
      'On, the Knowledge Graph’s tutor writes each new item’s lesson as soon as the item ' +
      'appears, so a click opens it finished; Lessons at once says how many it writes ' +
      'together (2 to start, up to 12). Each lesson is a call to your model, so it starts ' +
      'off. Like the graph size, it lives in this browser.',
    stage: 'graph/knowledge',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-s2-key"]',
    title: 'Where the papers come from',
    body:
      'Semantic Scholar and OpenAlex both work with no key, on tighter public rate ' +
      'limits. A free S2 key is the single biggest speed-up available, and this is also ' +
      'where the optional offline citations corpus is pointed.',
    stage: 'providers',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-vendor-apply"]',
    title: 'Nova’s vendors',
    body:
      'Model Providers holds the credentials for each vendor Curious Astronaut can reach — Google ' +
      'and a local Ollama cost nothing. Under each one, "Apply Default Models" gives every ' +
      'agent the newest of that vendor’s models suited to its work in one click, the ' +
      'strongest for research and the cheapest for short jobs, and takes you to Agent ' +
      'Settings to see it, prices included — the quick way ' +
      'onto a free tier, or off a vendor that is rate-limiting you.',
    stage: 'agents/providers',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-agent-model"]',
    title: 'One model per agent',
    body:
      'Agent Settings has a tab for each agent, on a row that scrolls sideways. Pick a tab to change its vendor, model and ' +
      'tuning knobs. Mixing is normal — a free local model for the lecturer while the web ' +
      'scout stays on a cloud one that can actually search the web.',
    stage: 'agents/agents',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-sources-enabled"]',
    title: 'Your library',
    body:
      'Uploaded PDFs and fetched pages are embedded and searched on this machine — no ' +
      'API, nothing leaves the computer. This switch is the gate: off, the local model is ' +
      'never loaded and nothing new can be added; what’s already here is searched by exact ' +
      'words.',
    stage: 'sources/general',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-search-k"]',
    title: 'How much a search hands over',
    body:
      'Retrieval sets how many passages Nova gets per search of your library. ' +
      'Embedding picks the local model and device; Chunking decides how the text is cut ' +
      'into passages — change the model and the library needs re-embedding, from the notice at the top of this section. Figures ' +
      'chooses how the pictures in your PDFs are found: by a vision model, or free layout rules.',
    stage: 'sources/retrieval',
    presentIf: SETTINGS_NAV,
  },
  {
    target: '[data-tour="settings-help"]',
    title: 'Run this again',
    body: 'This walk is always one click away. Close settings with the ✕ beside it.',
  },
]

/** Selectors that spotlight Nova herself — the astronaut or the panel. */
const NOVA_TARGETS = [NOVA_SPOT, NOVA_PRESENT]

/**
 * A tour as it should run with Nova set up or not (v9.45.0). Without an AI
 * model, Nova's own stops drop out — every stop staged on the open panel or
 * spotlighting it, and any marked `needs: 'nova'` — and the `'keyless'`
 * stops that stand in for them join. With one, the keyless stops drop.
 *
 * @param steps The tour's full list.
 * @param nova Whether Nova can run.
 * @returns The stops to walk.
 */
export function forNova(steps: TourStep[], nova: boolean): TourStep[] {
  return steps.filter((step) => {
    if (step.needs === 'keyless') return !nova
    if (nova) return true
    return (
      step.needs !== 'nova' && step.stage !== 'assistant' && !NOVA_TARGETS.includes(step.target)
    )
  })
}
