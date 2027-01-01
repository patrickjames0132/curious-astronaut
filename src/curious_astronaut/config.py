"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
Central configuration for Curious Astronaut, loaded from config.json.

Every tunable — paths, API keys, model names, agent definitions — lives in
one JSON file at the repo root, parsed by Pydantic into the nested
``config`` object below. There are **no defaults**: config.json must spell
out every value (copy ``config.example.json`` to start), and any mistake —
an unknown key, a negative limit, a misspelled literal — fails loudly at
import time instead of silently becoming a default. Each field carries its
own ``description`` explaining what it does and why its example value is
what it is; for cross-cutting rationale (why a config choice affects several
fields at once) see docs/configuration.md.

    from curious_astronaut.config import config
    config.llm.providers.anthropic.api_key
    config.llm.agents[0].model  # "anthropic:claude-sonnet-5-6"

The models are mutable on purpose: the test suite's autouse ``_isolate``
fixture points ``config.storage.data_dir`` at a per-test temp directory
and zeroes ``config.providers.s2.min_interval`` so tests never touch real data or
sleep. Keep field lookups late (``config.x.y`` at call time, not a
module-level ``from ... import y``) so those overrides are seen.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pathlib import Path
from typing import Literal

import platformdirs
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    NonNegativeFloat,
    NonNegativeInt,
    PositiveInt,
    ValidationError,
    ValidationInfo,
    field_validator,
    model_validator,
)

#: Where this package's own files live — in a checkout that is
#: ``src/curious_astronaut/``, in a wheel it is ``site-packages/curious_astronaut/``.
#: Read-only bundled assets (the config template, the built frontend) sit here
#: in an installed copy, so this is the anchor for *shipped* data.
PACKAGE_DIR = Path(__file__).resolve().parent


def _source_checkout_root() -> Path | None:
    """The repo root, when this package is being run out of a source checkout.

    The src-layout puts this file at ``<repo>/src/curious_astronaut/config.py``,
    so the repo root is two parents up; an installed copy sits at
    ``<venv>/lib/pythonX.Y/site-packages/curious_astronaut/`` where the same
    two hops land on ``lib/pythonX.Y`` instead. Requiring **both** a
    ``pyproject.toml`` and a ``src/`` directory there is what tells the two
    apart — an editable install still resolves to the real checkout, so
    development keeps the repo-root behaviour it has always had.

    Returns:
        The checkout's root directory, or None when running from an installed
        package.
    """
    candidate = PACKAGE_DIR.parents[1]
    if (candidate / "pyproject.toml").is_file() and (candidate / "src").is_dir():
        return candidate
    return None


#: The checkout root, or None when installed. Distinguishes the two modes.
CHECKOUT_ROOT = _source_checkout_root()

#: Base for everything the app **writes**: ``config.json``, the
#: ``.config-location`` sidecar, and any relative ``data_dir``. In a checkout
#: that is the repo root, exactly as before. Installed, it is a per-user
#: directory — site-packages is not writable and must not accumulate state.
#: One root for both config and data (rather than splitting config/data per
#: XDG) so the installed layout mirrors the repo's: ``config.json`` sitting
#: next to ``data/``, which keeps the docs and the settings UI honest.
PROJECT_ROOT = CHECKOUT_ROOT or Path(platformdirs.user_data_dir("curious-astronaut"))


class ConfigModel(BaseModel):
    """Base for every settings group: unknown keys in config.json are typos,
    so reject them instead of ignoring them.
    """

    model_config = ConfigDict(extra="forbid")


class StorageConfig(ConfigModel):
    """Where the app keeps its three SQLite databases, and the S2 corpus.

    Three separate DB files because three lifecycles: the graph cache is
    disposable (short TTL), the sources collection is expensive to rebuild
    (re-embedding your PDFs), and saved sessions are precious (never
    auto-evicted). Clearing one can never destroy another.
    """

    data_dir: Path = Field(
        description="Directory holding all three SQLite databases. A relative "
        "path is anchored to the repo root, not the process's cwd."
    )
    s2_corpus: Path | None = Field(
        default=None,
        description="Root of the offline S2 citations corpus — the downloaded .gz "
        "shards, the ingested Parquet, and the CURRENT pointer all live under this "
        "one directory, in per-release subtrees (releases/<id>/{raw,parquet}). "
        "Null turns the corpus off (the s2 provider falls back to the live citation "
        "endpoint). Kept outside the repo and gitignored — hundreds of GB; the "
        "shards half is deletable after a successful ingest. See "
        "integrations/semantic_scholar/corpus/README.md.",
    )

    @field_validator("data_dir", "s2_corpus")
    @classmethod
    def _anchor_to_repo_root(cls, path: Path | None) -> Path | None:
        """A relative path in config.json means "relative to the repo root".

        An absolute path (the corpus's common case — its own drive) passes
        untouched; None stays None (the corpus is simply not configured).
        """
        if path is None:
            return None
        path = path.expanduser()
        return path if path.is_absolute() else PROJECT_ROOT / path

    # The DB paths derive from data_dir, so overriding that one field (as the
    # tests do) relocates all storage at once.

    @property
    def skills_dir(self) -> Path:
        """The reader's skills for Nova, one Markdown file each. Not a setting
        (v10.34.0): they live with the rest of the app's data.
        """
        return self.data_dir / "skills"

    @property
    def cache_db(self) -> Path:
        """The ephemeral cache: graph snapshots, figures, code links."""
        return self.data_dir / "cache.db"

    @property
    def sources_db(self) -> Path:
        """The bring-your-own sources: chunks + local embeddings."""
        return self.data_dir / "sources.db"

    @property
    def sessions_db(self) -> Path:
        """Saved workspaces: a graph + its chat transcript, reopenable later."""
        return self.data_dir / "sessions.db"

    @property
    def watch_db(self) -> Path:
        """Nova keeps watch (v10.10.0): Sentinel's findings and its checks."""
        return self.data_dir / "watch.db"

    @property
    def known_db(self) -> Path:
        """Memory (2026-12-30, renamed from "What You Know" 2026-12-31): the reader's shared knowledge base."""
        return self.data_dir / "known.db"

    def ensure_dirs(self) -> None:
        """Create ``data_dir`` if missing.

        Called before every database open, so a fresh checkout works without
        any setup step.
        """
        self.data_dir.mkdir(parents=True, exist_ok=True)


class SemanticScholarConfig(ConfigModel):
    """Connection settings for the Semantic Scholar API — Curious Astronaut's academic-
    graph backbone.

    Curious Astronaut stores no paper corpus; it asks S2 on demand (the same data
    backbone Connected Papers uses). See docs/configuration.md for why
    ``min_interval`` and unauthenticated rate limits matter here.
    """

    api_key: str = Field(
        description="Free key from https://www.semanticscholar.org/product/api. "
        "Empty string works (keyless) but is rate-limited much harder."
    )
    graph_url: str = Field(description="Base URL of the Academic Graph API.")
    recs_url: str = Field(description="Base URL of the Recommendations API.")
    timeout: PositiveInt = Field(description="HTTP timeout in seconds for S2 requests.")
    min_interval: NonNegativeFloat = Field(
        description="Minimum seconds between S2 requests (self-imposed throttle, "
        "since even authenticated callers get ~1 req/sec). 0 disables it — tests do."
    )


class OpenAlexConfig(ConfigModel):
    """Connection settings for the OpenAlex API — the hybrid citation backbone.

    Since v4.0.0 OpenAlex supplies the **citation** relation (landmark + latest),
    because sorted, year-banded ``cites:`` queries return a seed's most-cited
    citers directly — no newest-first recency bias and no reference-list mining
    (which S2 needed, now retired). S2 still owns references, the *Similar*
    relation, and TL;DRs/details; the two are matched by DOI / arXiv id. See
    ``integrations/openalex/README.md`` and the OpenAlex spike in ``OnePager.md``.

    Pricing is metered (verified live 2026-07-09): a free API key grants $1/day,
    keyless (``mailto`` polite pool) $0.10/day; **id/DOI lookups are free**,
    search/filter ~$1 per 1,000 calls. A per-seed citation build is a handful of
    filter calls, so the free tier is ample — but keep the throttle polite.
    """

    api_key: str = Field(
        description="Free key from https://openalex.org/settings/api — grants "
        "$1/day of metered usage. Empty string works (keyless polite pool, "
        "$0.10/day). Sent as the ``api_key`` query param when set."
    )
    mailto: str = Field(
        description="Contact email for OpenAlex's 'polite pool' (sent as the "
        "``mailto`` query param) — faster, more reliable service and the courteous "
        "default even keyless. Empty string omits it."
    )
    base_url: str = Field(description="Base URL of the OpenAlex API (one unified endpoint).")
    timeout: PositiveInt = Field(description="HTTP timeout in seconds for OpenAlex requests.")
    min_interval: NonNegativeFloat = Field(
        description="Minimum seconds between OpenAlex requests (self-imposed throttle; "
        "OpenAlex allows ~10 req/sec, so this stays well under). 0 disables it — tests do."
    )


class YouTubeConfig(ConfigModel):
    """The YouTube Data API, for the videos beside a Knowledge Graph lesson
    (v10.40.0). Optional: without a key, lessons show none.
    """

    api_key: str = Field(
        default="",
        description="Free key from https://console.cloud.google.com, with the YouTube "
        "Data API v3 turned on: 100 searches a day, one or two per lesson. Empty "
        "string = no videos.",
    )


class ProvidersConfig(ConfigModel):
    """The external data APIs the graph is built from, one sub-object per
    service — plus which of them is the default.

    Groups the academic-data backbones (Semantic Scholar, OpenAlex) the same
    way ``llm.providers`` groups the LLM vendors: connection settings — keys,
    URLs, timeouts, throttles — live together, per service. Adding a data
    source later is purely additive: a new field here, no redesign.
    ``default_provider`` lives here beside the services it chooses between,
    not under ``graph``.
    """

    s2: SemanticScholarConfig
    openalex: OpenAlexConfig
    youtube: YouTubeConfig = Field(
        default_factory=YouTubeConfig,
        description="Lesson videos (v10.40.0). Never a source of papers.",
    )
    default_provider: Literal["s2", "openalex"] = Field(
        description="Which academic-data backend a new graph is built from when the "
        "request doesn't name one — the initial state of the header provider selector. "
        "Since v5.0.0 a graph is built from ONE provider end-to-end (no cross-source "
        "hybrid): 's2' (Semantic Scholar) is the safe default — the seed's own citation "
        "count is complete and every relation resolves, though its live citation endpoint "
        "is newest-first, so landmark citers are recency-biased until the offline S2 "
        "citations corpus lands. 'openalex' returns server-sorted landmark citers directly, "
        "but reads the seed from OpenAlex's own record (a famous published paper resolves "
        "to its lower-cited arXiv-preprint stub). The user overrides this per graph from "
        "the header dropdown."
    )


class GraphConfig(ConfigModel):
    """The graph build's one remaining knob — the snapshot cache.

    Deliberately minimal: the app **sizes every relation itself** (the
    adaptive rules in ``services/graph/budget.py`` and ``bands.py``, with the
    shared guards and band-shape defaults in ``integrations/caps.py``), so
    there are no per-relation count caps, no adaptive on/off toggles, and no
    band-shape fields here — all deleted as knobs nobody turned. The default
    provider lives with the providers (``providers.default_provider``). See
    docs/configuration.md.
    """

    cache_ttl: NonNegativeInt = Field(
        description="Seconds a graph snapshot stays cached before rebuilding. "
        "Citation data changes slowly, so a day keeps repeat exploration instant."
    )


#: The Anthropic key the template carried until v9.45.0: a placeholder, never
#: a key, and still present in every config.json copied from that template.
_ANTHROPIC_PLACEHOLDER = "sk-ant-..."


class AnthropicConfig(ConfigModel):
    """Credentials for the Anthropic API.

    Mirrors ``pydantic_ai.providers.anthropic.AnthropicProvider(api_key=...)``
    directly — this value is passed straight through when an agent factory
    builds a real PydanticAI provider, rather than relying on PydanticAI's
    own environment-variable fallback.
    """

    api_key: str = Field(description="Key from https://console.anthropic.com.")

    @property
    def configured(self) -> bool:
        """Whether this vendor is usable — i.e. a real key was actually filled in.

        The template shipped ``"sk-ant-..."`` here until v9.45.0, and every
        install copies the template on first run, so that placeholder sits in
        config files in the wild. Counting it as a key made a fresh install
        believe Nova was set up and fail every AI call on a bad key instead
        of saying no AI is configured (see docs/bugs/).
        """
        key = self.api_key.strip()
        return bool(key) and key != _ANTHROPIC_PLACEHOLDER


class OpenAIConfig(ConfigModel):
    """Credentials for OpenAI, or for any OpenAI-compatible server.

    ``base_url`` is the reason this is more than an api_key: leaving it blank
    means OpenAI's own endpoint, while setting it points the very same
    adapter at anything speaking the OpenAI chat API — Groq, OpenRouter,
    Together, DeepSeek, LM Studio, llama.cpp. That is a lot of reach,
    including several free tiers, for one wired vendor. (Ollama has its own
    entry below purely because it needs no key and PydanticAI ships a
    dedicated provider for it.)
    """

    api_key: str = Field(
        description="Key from https://platform.openai.com/api-keys. For an "
        "OpenAI-compatible server that wants no key, leave it blank and set base_url."
    )
    base_url: str = Field(
        description="Blank = OpenAI's own API, over its Responses endpoint. Otherwise "
        "the full base URL of an OpenAI-compatible endpoint, e.g. "
        "'https://api.groq.com/openai/v1', driven over chat-completions."
    )

    @property
    def configured(self) -> bool:
        """Usable with either a key (OpenAI proper) or a base_url (a compatible server)."""
        return bool(self.api_key.strip() or self.base_url.strip())


class GoogleConfig(ConfigModel):
    """Credentials for Google's Gemini API.

    Worth naming explicitly among the paid vendors: Google AI Studio issues a
    free-tier key, which makes this one of the two ways (with Ollama) to run
    Curious Astronaut's teacher at no cost. Quota-limited and revocable, so it is a
    complement to the local path rather than a replacement for it.
    """

    api_key: str = Field(description="Key from https://aistudio.google.com/apikey.")

    @property
    def configured(self) -> bool:
        """Whether this vendor is usable — i.e. the key was actually filled in."""
        return bool(self.api_key.strip())


class OllamaConfig(ConfigModel):
    """Where a local Ollama server is listening — no credentials, by design.

    This is the vendor the project most wants working (see OnePager's
    *Reach & access*): it costs nothing, needs no signup, and keeps the whole
    conversation on the machine, which is the same promise the local source
    library already makes. The trade is real and not hidden: a local model has
    no provider-side web search, so the web scout degrades (see
    ``factory.supports_web_search``), and a small model may not hold the
    researcher's tool-calling loop together.
    """

    base_url: str = Field(
        description="Blank = Ollama off. Otherwise the OpenAI-compatible endpoint of "
        "a running server, normally 'http://localhost:11434/v1' (note the '/v1')."
    )

    @property
    def configured(self) -> bool:
        """Usable when a server URL is set — there is no key to check."""
        return bool(self.base_url.strip())


class LLMProvidersConfig(ConfigModel):
    """Backend LLM providers this app can reach, keyed by vendor name.

    One sub-object per vendor — mirrors PydanticAI's own per-vendor
    ``Provider`` classes (``AnthropicProvider``, ``OpenAIProvider``, ...).
    Every ``AgentConfig.model``'s ``"<provider>:<model>"`` prefix must name a
    vendor that exists here (``LLMConfig`` validates this).
    (Distinct from the top-level ``providers`` group, which holds the
    external *data* APIs — S2, OpenAlex.)

    **Every vendor block must be present; its values may be blank.** That is
    the same rule the data-provider keys follow, and it is what lets the app
    run with no LLM at all (the graph explorer is keyless; only the teacher
    needs a vendor). A blank block means *not configured*, which is checked
    at request time by the factory rather than at load — so a user who has
    not chosen a vendor still gets a working app and an honest message,
    instead of a stack trace at startup.
    """

    anthropic: AnthropicConfig
    openai: OpenAIConfig
    google: GoogleConfig
    ollama: OllamaConfig

    def configured_vendors(self) -> list[str]:
        """Vendor names whose credentials are actually filled in.

        Returns:
            The subset of vendor field names usable right now, in declaration
            order. Empty is a legitimate state — it means the teacher is off
            and the graph explorer still works.
        """
        return [
            name
            for name in type(self).model_fields
            if getattr(getattr(self, name), "configured", False)
        ]


class LecturerExtras(ConfigModel):
    """The lecturer's knobs: the beat-count bounds.

    ``frontier_window_months`` sat here until v7.17.0, sizing THE CURRENT
    FRONTIER lecture's recency window. That lecture is gone — one lecture now
    narrates whatever the reader scoped — so the knob had nothing left to
    size.
    """

    min_beats: PositiveInt = Field(
        default=7,
        description="Fewest beats a lecture asks for. Too few for a multi-decade story "
        "forces skipping, which is why this was widened from 5.",
    )
    max_beats: PositiveInt = Field(
        default=12,
        description="Most beats a lecture asks for. The bound lives in the prompt (there "
        "is no hard output cap) and is what keeps lecture length in check — raising it "
        "materially lengthens (and slows) every lecture.",
    )

    @model_validator(mode="after")
    def _beats_bound_is_ordered(self) -> LecturerExtras:
        """A lecture can't want more beats at minimum than at maximum."""
        if self.min_beats > self.max_beats:
            raise ValueError(
                f"min_beats ({self.min_beats}) must not exceed max_beats ({self.max_beats})"
            )
        return self


class ResearcherExtras(ConfigModel):
    """The researcher's per-question budgets — the ceilings on one agentic run.

    Every one is a hard stop on cost and latency, so they're bounded types
    rather than free ints: a zero read budget is legitimate (turn the tool
    off), a negative one is nonsense.
    """

    max_steps: PositiveInt = Field(
        default=16,
        description="Total tool calls per question, across all tools. Raised from 12 in "
        "v7.1.0: the agent is now asked to sweep three sources and then follow the web's "
        "names back into the literature, and 12 was chosen when it had fewer obligations. "
        "Running out isn't fatal (every tool then answers 'answer now', and the coverage "
        "guard stops demanding what it can no longer reach) — it just lands a thinner answer.",
    )
    full_reads: NonNegativeInt = Field(
        default=4, description="Full-text paper reads per question — the priciest tokens."
    )
    summary_reads: NonNegativeInt = Field(
        default=12, description="Abstract/TL;DR reads per question."
    )
    hops: NonNegativeInt = Field(
        default=5, description="expand_node calls per question — bounds graph growth."
    )
    expand_limit: PositiveInt = Field(
        default=8, description="Neighbors fetched per expand_node hop."
    )
    searches: NonNegativeInt = Field(
        default=3, description="find_papers calls per question — bounds off-graph reach. "
        "Each one is a whole paper-scout run, which issues several queries of its own "
        "(see the paper_scout entry), so this is cheaper to raise than it looks and "
        "more expensive to spend.",
    )
    search_limit: PositiveInt = Field(default=8, description="Hits fetched per search.")
    web_searches: NonNegativeInt = Field(
        default=3,
        description="search_web calls per question — each is a whole web-scout run. "
        "This is also the web's on/off switch: 0 unregisters the tool AND drops the web "
        "from the coverage guard, so answers stop reaching for it entirely rather than "
        "being asked for a source they can't get.",
    )
    source_searches: NonNegativeInt = Field(
        default=5, description="Library-retrieval calls per question."
    )
    figures: NonNegativeInt = Field(
        default=3, description="show_source_figure calls per answer (0 disables figures)."
    )
    fulltext_max_chars: PositiveInt = Field(
        default=8000,
        description="Characters kept per full-text read, so one read can't flood the context.",
    )


class PaperScoutExtras(ConfigModel):
    """The paper scout's per-run ceilings.

    Small on purpose. The scout's value is *re*-formulation — try, look, try
    again with better words or a year floor — which takes two or three
    attempts, not ten. A wide budget buys diminishing hits at real latency,
    since every attempt is a live provider call the reader waits on.
    """

    searches: PositiveInt = Field(
        default=4, description="Queries one scouting run may issue before it must report."
    )
    search_limit: PositiveInt = Field(default=8, description="Hits fetched per query.")


class WebScoutExtras(ConfigModel):
    """The web scout's per-run ceiling.

    Unlike every other budget here, this one is enforced by the *provider*:
    it is passed to Anthropic's native ``WebSearchTool`` as ``max_uses``, so
    the model cannot exceed it however it's prompted.
    """

    max_uses: PositiveInt = Field(
        default=4, description="Web searches one run may make, enforced provider-side."
    )
    news_searches: PositiveInt = Field(
        default=4,
        le=12,
        description="Web searches one Frontier news run may make (v10.3.0), enforced "
        "provider-side like max_uses. Its own budget: news digs further than an answer's "
        "grounding, which a reader waits on.",
    )


class TutorExtras(ConfigModel):
    """The tutor's knobs: how wide one expansion is, how long a lesson runs, and
    how many images it shows (the most and the fewest).

    The tutor writes the knowledge network (Phase 5b): it breaks a paper or a
    concept into the prerequisites needed to understand it, and writes the
    lesson for each one. Both knobs trade depth against the reader's time.
    """

    children: PositiveInt = Field(
        default=6,
        le=12,
        description="Most concepts one breakdown may list. The tutor names fewer "
        "when fewer are genuinely needed. Wider trees are harder to work through as a "
        "course, which is why this is capped at 12. A breakdown by contents "
        "(the Knowledge Graph's Contents switch) isn't held to it: every chapter and section shows.",
    )
    lesson_words: PositiveInt = Field(
        default=350,
        ge=100,
        le=1500,
        description="Roughly how long a lesson runs, in words. A target the prompt "
        "asks for, not a hard cap. Longer lessons cost more and take longer to stream.",
    )
    images: NonNegativeInt = Field(
        default=3,
        le=6,
        description="Most images a lesson shows (v8.24.0), which the tutor finds in your "
        "library, papers and the web while it writes. 0 turns lesson images off: every "
        "lesson is a quick response.",
    )
    min_images: NonNegativeInt = Field(
        default=2,
        le=6,
        description="Fewest images a lesson shows (v8.32.0): one written with fewer is sent "
        "back to place more, unless its searches find nothing that shows the idea. Never "
        "more than ``images``. 0 leaves it to the tutor.",
    )
    image_searches: PositiveInt = Field(
        default=4,
        le=8,
        description="find_images calls per lesson (v8.24.0), like the researcher's search "
        "limits. Each one looks in your library, papers and the web at once and shows the "
        "tutor its candidates' pixels, so more searches find more images but cost more "
        "tokens and time.",
    )


class SummarizerExtras(ConfigModel):
    """The summarizer's knobs, for whatever it summarizes.

    Its own since v10.38.0 (Patrick: an agent never uses another's settings),
    and named for summaries rather than for a feature that shows one. A TL;DR
    is a summary too, but always one sentence with no figures, so neither
    changes it.
    """

    summary_words: PositiveInt = Field(
        default=800,
        ge=100,
        le=1500,
        description="Roughly how long a full summary runs, in words. A target the prompt "
        "asks for, not a hard cap; a short text gets a shorter one, and a TL;DR stays one "
        "sentence.",
    )
    figures: NonNegativeInt = Field(
        default=3,
        le=6,
        description="Most figures a summary shows, only ever ones from the text it "
        "summarizes. 0 turns them off.",
    )


#: Which typed knob model validates each agent's ``extras`` — the registry
#: ``AgentConfig`` looks itself up in. An agent absent from here has no
#: tunable knobs and must leave ``extras`` empty. Adding a knob means adding
#: a field to the model here (with its default and description), not a bare
#: key in config.json.
AGENT_EXTRAS: dict[str, type[ConfigModel]] = {
    "lecturer": LecturerExtras,
    "researcher": ResearcherExtras,
    "paper_scout": PaperScoutExtras,
    "web_scout": WebScoutExtras,
    "tutor": TutorExtras,
    "summarizer": SummarizerExtras,
}


class AgentConfig(ConfigModel):
    """One configured agent: which model it runs, plus its tunables.

    One entry per sub-agent package under ``agents/`` (they land one at a
    time — see ``src/curious_astronaut/agents/README.md``), looked up by ``id``.
    Deliberately *thin*: an agent's words (system prompt, skills) and its
    tool functions are code, defined in its own package's ``config.py`` and
    ``tools.py`` — this entry supplies only what an operator tunes: the
    model and the knobs. ``extras`` is the escape hatch for knobs that
    don't have a permanent typed home yet (e.g. tool-call budgets): stash
    them there while building, then promote anything that earns its keep to
    a proper typed field once its shape has settled.
    """

    id: str = Field(
        min_length=1, description="Unique key other code uses to look this agent up."
    )
    model: str = Field(
        description="Which model this agent runs, as PydanticAI's own "
        "'<provider>:<model_name>' string (e.g. 'anthropic:claude-sonnet-5-6'). The "
        "prefix must name a vendor configured under `providers`."
    )
    extras: dict[str, int] = Field(
        description="This agent's tuning knobs — validated against the typed model "
        "registered for its `id` (see AGENT_EXTRAS), so a nonsensical value is "
        "rejected at load instead of reaching the agent. Omitted knobs take the "
        "model's default, and the stored value is always the fully-populated set. "
        "An agent with no registered knobs must leave this empty."
    )

    @field_validator("model")
    @classmethod
    def _model_has_provider_prefix(cls, model: str) -> str:
        """Catch a bare model name early — PydanticAI needs the vendor prefix."""
        if ":" not in model:
            raise ValueError(
                f"model {model!r} must be '<provider>:<model_name>', e.g. "
                "'anthropic:claude-sonnet-5-6'"
            )
        return model

    @field_validator("extras")
    @classmethod
    def _extras_match_this_agents_schema(
        cls, extras: dict[str, int], info: ValidationInfo
    ) -> dict[str, int]:
        """Validate the knobs against this agent's typed model, filling defaults.

        The knobs used to be a free-form ``dict[str, Any]`` that each agent
        package range-checked by hand at import — so a value the hand-check
        didn't cover (a negative ``min_beats``, say) sailed through the
        settings modal's save and only misbehaved later. Validation lives here
        now, so every writer of the config — hand-edit, modal, or test — hits
        the same typed schema. Runs as a *field* validator so a failure is
        reported at ``…agents.<n>.extras``, which is where the reader has to
        go to fix it.

        Args:
            extras: The knob values as written in the config file.
            info: Pydantic's validation context — ``id`` is already validated
                (it's declared first), so it can be read from ``info.data``.

        Returns:
            The validated, fully populated knob set.

        Raises:
            ValueError: When a knob is unknown, out of range, or supplied for
                an agent that has none.
        """
        agent_id = info.data.get("id")
        schema = AGENT_EXTRAS.get(agent_id) if isinstance(agent_id, str) else None
        if schema is None:
            if extras:
                raise ValueError(
                    f"agent {agent_id!r} has no tunable knobs — extras must be empty, "
                    f"got {sorted(extras)}"
                )
            return extras
        try:
            return dict(schema.model_validate(extras).model_dump())
        except ValidationError as error:
            # Flatten the inner model's failures into one readable line each —
            # the reader wants the knob name and the rule, not a nested dump.
            raise ValueError(
                "; ".join(
                    f"{'.'.join(str(part) for part in item['loc']) or 'extras'}: {item['msg']}"
                    for item in error.errors()
                )
            ) from None

    @property
    def provider(self) -> str:
        """The vendor name parsed from ``model``'s '<provider>:<model_name>' prefix."""
        return self.model.split(":", 1)[0]


DEFAULT_AGENTS: tuple[dict, ...] = (
    {"id": "figure_scout", "model": "anthropic:claude-haiku-5-5", "extras": {}},
    {"id": "visualizer", "model": "anthropic:claude-opus-5-6", "extras": {}},
    {"id": "sentinel", "model": "anthropic:claude-sonnet-5-6", "extras": {}},
    {"id": "briefer", "model": "anthropic:claude-sonnet-5-6", "extras": {}},
    # Not the tutor's model, though it ranks the tutor's courses: it has to be
    # quick, and the trial (2026-12-30) picked this one.
    {"id": "ranker", "model": "anthropic:claude-sonnet-5-6", "extras": {}},
)
"""Agents added after config files existed in the wild, with the entry an
older file gets (see ``LLMConfig._add_missing_default_agents``)."""

MODEL_FROM: dict[str, str] = {
    "visualizer": "tutor", "sentinel": "summarizer", "briefer": "researcher",
}
"""A default agent that takes another agent's model when its entry is
added, rather than its own default: the visualizer (v10.1.0) split off the
tutor, so a file from before keeps drawing visuals on the model it already
chose for the tutor until the reader picks another. Sentinel (v10.10.0)
takes the summarizer's, the cheap model a file already trusts with a job
that runs unattended. The briefer (2026-12-29) takes the researcher's, which
wrote the Frontier and Criticisms briefings until it had its own."""


class LLMConfig(ConfigModel):
    """Everything about talking to LLMs: which backend vendors we can reach
    (``providers``) and which agents are configured to use them (``agents``).

    Grouped together because an agent is meaningless without a provider to
    run it on, and this is a different concern from ``sources.embedding`` —
    that's a local embedding model for search, not a chat/tool-use LLM.
    """

    providers: LLMProvidersConfig
    agents: list[AgentConfig] = Field(min_length=1, description="Every agent the app can run.")

    @model_validator(mode="before")
    @classmethod
    def _add_missing_default_agents(cls, data: object) -> object:
        """Give a config.json from before an agent existed that agent's entry.

        The figure scout arrived in v9.64.0, after every existing config.json
        was written. Without an entry the agent could never run, and Settings
        would show it blank, so the default entry is added here; the next save
        writes it out. The visualizer (v10.1.0) takes the tutor's model
        rather than its own default (``MODEL_FROM``), since it was the tutor's
        until then.

        Args:
            data: The raw ``llm`` block.

        Returns:
            The block, with any missing default agent appended.
        """
        # An empty list stays empty: that's an error to report, not fill.
        if isinstance(data, dict) and isinstance(data.get("agents"), list) and data["agents"]:
            present = {entry.get("id") for entry in data["agents"] if isinstance(entry, dict)}
            models = {
                entry.get("id"): entry.get("model")
                for entry in data["agents"]
                if isinstance(entry, dict) and isinstance(entry.get("model"), str)
            }
            missing = [
                {**entry, "model": models.get(MODEL_FROM.get(entry["id"], ""), entry["model"])}
                for entry in DEFAULT_AGENTS
                if entry["id"] not in present
            ]
            if missing:
                data = {**data, "agents": [*data["agents"], *(dict(entry) for entry in missing)]}
        return data

    @model_validator(mode="after")
    def _agent_ids_are_unique(self) -> LLMConfig:
        """Other code will look agents up by id — a duplicate would be ambiguous."""
        ids = [agent.id for agent in self.agents]
        dupes = {agent_id for agent_id in ids if ids.count(agent_id) > 1}
        if dupes:
            raise ValueError(f"duplicate agent id(s): {sorted(dupes)}")
        return self

    @model_validator(mode="after")
    def _agent_providers_are_configured(self) -> LLMConfig:
        """An agent naming an unconfigured vendor would fail at first request,
        not at load — catch it here instead.
        """
        configured = LLMProvidersConfig.model_fields.keys()
        for agent in self.agents:
            if agent.provider not in configured:
                raise ValueError(
                    f"agent {agent.id!r} wants provider {agent.provider!r}, but only "
                    f"{sorted(configured)} are configured under `providers`"
                )
        return self


class Embedding(ConfigModel):
    """The local embedding model used to make uploaded sources searchable."""

    model: str = Field(
        min_length=1,
        description="sentence-transformers model id. Changing it means re-embedding "
        "the library — its vectors were made by the old model — which the Library "
        "offers to do; until then search there is by keywords only. The vector "
        "size comes from the model itself.",
    )
    query_prefix: str = Field(
        description="Instruction prepended to SEARCH QUERIES only (never to stored "
        "passages). Asymmetric-retrieval models want one; symmetric models like the "
        "default MiniLM leave it empty."
    )
    device: str = Field(
        default="auto",
        description="Torch device the embedder runs on. 'auto' delegates to "
        "sentence-transformers, which picks the best available (cuda on a Windows/Linux "
        "box with a CUDA torch build, mps on Apple silicon, else cpu). Set an explicit "
        "torch device string ('cpu', 'cuda', 'cuda:1', 'mps') to override — a bad or "
        "unavailable device falls back to cpu rather than breaking search.",
    )

    @model_validator(mode="before")
    @classmethod
    def _drop_the_old_dim_key(cls, data: object) -> object:
        """Ignore a pre-v9.37.0 config's ``dim``.

        The vector size was a setting until it was read from the model itself
        (the library records it, ``services/sources/store.py``). Every existing
        ``config.json`` still says ``dim``, and an unknown key fails startup,
        so it is dropped here; the next save from the settings modal leaves it
        out.

        Args:
            data: The raw ``embedding`` block.

        Returns:
            The block without ``dim``.
        """
        if isinstance(data, dict) and "dim" in data:
            data = {key: value for key, value in data.items() if key != "dim"}
        return data


ChunkingStrategy = Literal["fixed", "sentence", "paragraph", "section"]
"""How a source's text is cut into passages — see services/sources/chunking.py."""

ChunkingUnit = Literal["characters", "tokens"]
"""What a chunk's ``size`` and ``overlap`` are counted in."""


class Chunking(ConfigModel):
    """How uploaded text is split into embeddable, searchable passages.

    This is the library's **default**, applied to every new upload; each source
    can be re-chunked with its own choice from the Library, and remembers it.
    """

    strategy: ChunkingStrategy = Field(
        default="fixed",
        description="Where passage boundaries fall. 'fixed' packs words up to the "
        "size, ignoring structure; 'sentence' never cuts mid-sentence; 'paragraph' "
        "keeps paragraphs whole where they fit; 'section' also never lets a passage "
        "cross a heading from the PDF's outline (a PDF without one, or a web page, "
        "falls back to 'paragraph'). Section passages may span pages and cite the "
        "page they start on. See services/sources/README.md.",
    )
    unit: ChunkingUnit = Field(
        default="characters",
        description="What 'size' and 'overlap' count. 'tokens' counts the embedding "
        "model's own word-pieces, so no passage can overflow the model's input limit "
        "(a size above it is lowered to it); 'characters' is model-agnostic but only "
        "approximates that limit.",
    )
    size: PositiveInt = Field(
        description="Target passage size, in 'unit'. In characters it must respect "
        "the embedding model's token limit — MiniLM truncates at ~256 word-pieces "
        "(~1000 chars), so anything longer has its tail embedded into nothing, i.e. "
        "unsearchable text. In tokens, ~200 leaves MiniLM headroom."
    )
    overlap: NonNegativeInt = Field(
        description="How much of a passage's end is repeated at the start of the "
        "next, in 'unit', so a sentence straddling a boundary stays findable from "
        "either side. Whole words, sentences or paragraphs are carried, never part "
        "of one. Must be smaller than 'size'."
    )

    @model_validator(mode="before")
    @classmethod
    def _accept_the_old_size_key(cls, data: object) -> object:
        """Read a pre-strategies config's ``chars`` as ``size``.

        The field was ``chars`` until sizes could be counted in tokens too.
        Every existing ``config.json`` still says ``chars``, and an unknown key
        fails startup, so the old name is read as the new one here; the next
        save from the settings modal writes ``size`` out.

        Args:
            data: The raw ``chunking`` block.

        Returns:
            The block without ``chars``: renamed to ``size`` when that's
            absent, dropped when both are there (a draft of an old file
            edited in the modal carries both).
        """
        if isinstance(data, dict) and "chars" in data:
            data = dict(data)
            chars = data.pop("chars")
            data.setdefault("size", chars)
        return data

    @model_validator(mode="after")
    def _overlap_fits_inside_chunk(self) -> Chunking:
        """An overlap as big as the chunk would make chunking loop forever."""
        if self.overlap >= self.size:
            raise ValueError(f"overlap ({self.overlap}) must be smaller than size ({self.size})")
        return self


class Retrieval(ConfigModel):
    """Search over the local sources: hybrid semantic + lexical retrieval.

    Semantic ranking (vector KNN) is fused with lexical ranking (FTS5 BM25)
    via Reciprocal Rank Fusion, so exact terms and proper nouns the embedder
    blurs together still surface.
    """

    search_k: PositiveInt = Field(
        description="Passages returned by a single search — used by both the "
        "teaching assistant's search_sources tool and the graph-free sources chat."
    )
    hybrid: bool = Field(
        description="Fuse semantic + lexical ranking via RRF. When false, falls "
        "back to pure vector search; lexical is skipped automatically if the "
        "SQLite build lacks FTS5."
    )
    rrf_k: PositiveInt = Field(
        description="RRF rank-damping constant. 60 is the standard value from the "
        "Reciprocal Rank Fusion paper."
    )
    chat_k: PositiveInt = Field(
        description="Passages retrieved for the graph-free sources chat — higher "
        "than search_k because it's the answer's only grounding (no paper reading, "
        "no follow-up searches)."
    )


FigureFinder = Literal["vision", "layout"]
FigureScan = Literal["lazy", "upload"]


class Figures(ConfigModel):
    """How figures are found in uploaded PDFs (v9.64.0).

    Two finders. ``layout`` is the caption-anchored miner
    (``services/pdf/floats.py``): free and local, but it finds only captioned
    figures and can crop wide. ``vision`` shows each page to the
    ``figure_scout`` agent's model, which boxes every figure, diagram, table
    and algorithm, captioned or not; the box is then shrunk to the ink inside
    it. Vision falls back to layout whenever its model can't run (no key).
    Every field has a default so a config.json from before this block loads.
    """

    finder: FigureFinder = Field(
        default="vision",
        description="'vision' (the figure_scout agent's model looks at each page) "
        "or 'layout' (the free caption-anchored miner). Vision needs a configured "
        "model that can read images; without one, layout is used.",
    )
    scan: FigureScan = Field(
        default="lazy",
        description="When vision scans a book's pages. 'lazy' scans a page (and its "
        "neighbours) the first time a figure on it is asked for, paying only for pages "
        "used; 'upload' scans every page in the background after a PDF is added. "
        "Pages already scanned are kept either way.",
    )
    neighbor_pages: int = Field(
        default=2,
        ge=0,
        le=5,
        description="Pages scanned on each side of a requested page, in parallel — "
        "figures are often set a page after the text that discusses them.",
    )


class SourcesConfig(ConfigModel):
    """Bring-your-own sources: local ingestion, embedding, and retrieval.

    Named ``sources`` (not ``library``) to match what this feature is
    actually called everywhere else in the app — the Sources drawer, the
    `/api/sources` routes — and to avoid the ambiguity with Python packages
    that "library" invites.

    Uploaded PDFs and fetched web pages are chunked and embedded LOCALLY —
    no API, no key; the text never leaves the machine (which matters for
    copyrighted books). The one exception is ``figures.finder = "vision"``,
    which shows the AI model the PDF pages it scans for figures. If the
    embedding model can't load, everything
    degrades gracefully: ingestion and search report "unavailable" instead
    of crashing the app.
    """

    semantic_enabled: bool = Field(
        description="Master switch for the whole bring-your-own-sources feature."
    )
    embedding: Embedding
    chunking: Chunking
    retrieval: Retrieval
    figures: Figures = Field(default_factory=Figures)


class MiningCaps(ConfigModel):
    """How much of one PDF the float miner will look at — one set of caps per
    corpus, because limits tuned for papers were silent data loss on books
    (docs/bugs/, the Sarsa(λ) incident).
    """

    max_floats: PositiveInt = Field(
        description="Stop mining after this many figures/tables/algorithms."
    )
    max_pages: PositiveInt = Field(description="Scan at most this many pages.")


class PdfConfig(ConfigModel):
    """Fetching and mining open-access PDFs for papers with no ar5iv render.

    Journal papers (and the rare arXiv paper ar5iv can't convert) have no
    HTML render to read text/figures from; when a provider reports an
    open-access PDF URL, Curious Astronaut downloads it once into a small on-disk cache
    and mines it with pymupdf — full text for the researcher's ``read_paper``
    and caption-anchored figures/tables/algorithms for the detail panel and
    ``show_figure``. Everything degrades gracefully: a paywalled, oversized,
    or unparseable PDF simply reports "unavailable".
    """

    max_bytes: PositiveInt = Field(
        description="Largest PDF the fetcher will download, in bytes. Oversized "
        "files abort mid-stream and report unavailable — 25 MB covers virtually "
        "every paper while keeping a hostile/mislabeled URL from filling the disk."
    )
    timeout: PositiveInt = Field(
        description="HTTP timeout in seconds for one PDF download. PDFs are much "
        "bigger than API responses, so this is separate from (and longer than) the "
        "provider timeouts."
    )
    cache_files: PositiveInt = Field(
        description="Maximum PDFs kept in the on-disk cache (data_dir/pdf/downloads); "
        "the least-recently-used files beyond it are pruned after each download. "
        "At ~2 MB per typical paper, 200 files ≈ 400 MB."
    )
    research_papers: MiningCaps = Field(
        description="Mining caps for open-access PAPER PDFs (the graph's journal "
        "papers). Papers are short and mined on a panel open, so these stay small: "
        "12 floats is the pymupdf twin of the ar5iv extractor's 8-figure cap (a "
        "little higher because tables and algorithms count too), and 80 pages "
        "covers even long papers while keeping a mislabeled 1000-page scan from "
        "stalling the panel."
    )
    library_documents: MiningCaps = Field(
        description="Mining caps for UPLOADED LIBRARY PDFs, sized for textbooks "
        "instead of papers: hundreds of numbered figures, all of which must be "
        "addressable (chapter 12's included — the Sarsa(λ) lesson in "
        "docs/bugs/). Mining runs once per upload and is cached (~6s for a "
        "548-page book); the caps only guard against pathological documents."
    )
    render_dpi: PositiveInt = Field(
        description="Resolution for rendering a mined float's page region to PNG. "
        "150 dpi reads crisply in the panel/lightbox without ballooning image size."
    )


class ServerConfig(ConfigModel):
    """Where the Flask app listens, how loudly it logs, and the route-owned
    conversation policy.
    """

    host: str = Field(min_length=1, description="Interface Flask binds to.")
    port: int = Field(ge=1, le=65535, description="TCP port Flask listens on.")
    debug: bool = Field(
        description="Verbose (DEBUG-level) logging, including the arXiv client's "
        "per-page requests."
    )
    allowed_hosts: list[str] = Field(
        default_factory=list,
        description="Extra host names the app may be opened at, e.g. "
        "'astronaut.example.com' when it's hosted behind a domain. localhost and "
        "IP addresses always work; any other name is refused, or a website could "
        "point its own domain at the app and read it (v10.32.2).",
    )
    history_turns: PositiveInt = Field(
        description="Past user+assistant turn pairs each chat keeps as context. "
        "The whole retained window is re-sent to the model on every follow-up, "
        "so this caps token cost and context growth, not storage."
    )


class UIConfig(ConfigModel):
    """Frontend defaults — what a fresh browser starts with.

    Same shape of setting as ``providers.default_provider``: config decides
    where the UI *starts*, and an in-app control overrides it from there,
    remembered per browser. Nothing here affects a request; it's the opening
    state of a preference the user owns.
    """

    default_theme: Literal["dark", "light"] = Field(
        description="Which colour theme a browser with no saved preference opens in. "
        "The header's toggle overrides it and remembers the choice locally, so this "
        "is the default, not a lock. 'dark' is the app's native look — the relation "
        "palette (gold seed, blue references, green landmarks) is tuned against it, "
        "though it reads on either background."
    )


class KernelServerConfig(ConfigModel):
    """The Jupyter server Skylab works on: its files and its notebooks' kernels
    (v10.18.0 for kernels; since v10.25.0 both, and Skylab needs one).
    """

    url: str = Field(
        default="",
        description="The server's address, e.g. 'http://127.0.0.1:8888'. Its root "
        "folder is Skylab's folder, read and written over its contents API; it must "
        "allow hidden files (--ContentsManager.allow_hidden=True) for Skylab's folder "
        "markers. Empty leaves Skylab off until one is set.",
    )
    token: str = Field(
        default="",
        description="The server's token. Anyone holding it can run code on that "
        "machine, so it is kept like an API key.",
    )


class SkylabConfig(ConfigModel):
    """Skylab, the reader's notes and notebooks, on a Jupyter server (v10.25.0)."""

    kernel_server: KernelServerConfig = Field(
        default_factory=KernelServerConfig,
        description="The Jupyter server Skylab's files and kernels live on (v10.25.0); "
        "Skylab is off while its url is empty.",
    )


class LookoutConfig(ConfigModel):
    """Lookout, the inbox of new papers around the reader's explorations: how
    often it checks on its own, whether new papers chime, which explorations
    it follows, how many findings one check keeps, and how widely it looks
    around each paper.

    Its own section since v10.29.0. These were the ``sentinel`` agent's
    ``extras``, but they're about the inbox; the agent entry keeps the model.
    """

    recent_days: PositiveInt = Field(
        default=30,
        le=365,
        description="An exploration opened in this many days is watched; older ones "
        "drop out until opened again.",
    )
    picks: PositiveInt = Field(
        default=5,
        le=10,
        description="The most findings one check keeps for an exploration, each with "
        "a line on why it matters.",
    )
    related_from: int = Field(
        default=5,
        ge=0,
        le=20,
        description="For each watched paper, how many of its newest citers to ask S2 "
        "for related papers (Frontier's related papers); 0 for citers only. Each is a "
        "provider call, and a check runs over every watched paper.",
    )
    every_days: Literal[0, 1, 7, 14] = Field(
        default=7,
        description="How often Lookout checks on its own while the app runs, in days: "
        "daily (1), weekly (7) or every two weeks (14); 0 for only on Check now. A "
        "check that's due when the app starts runs soon after (v10.14.0).",
    )
    sound: bool = Field(
        default=False,
        description="A soft chime when a check keeps new papers for you, with the corner "
        "notice (v10.26.0); off by default.",
    )


class KnownConfig(ConfigModel):
    """Memory (2026-12-30, renamed from "What You Know" 2026-12-31): one
    shared list of what the reader already knows, gathered from every
    course's check-offs and from what they tell Nova directly in chat. It
    shapes how every assistant explains — never what is true — and is never
    cited or treated as grounding.
    """

    enabled: bool = Field(
        default=True,
        description="Master switch for Nova's side of the feature: off, no answer's "
        "prompt carries the shared list and remember_known isn't offered, so nothing "
        "the reader says in chat is added. The page and a course's check-offs keep "
        "syncing to it either way — this only stops Nova from reading or writing it.",
    )


class Config(ConfigModel):
    """All configuration, grouped by the part of the app that consumes it."""

    storage: StorageConfig
    providers: ProvidersConfig
    graph: GraphConfig
    sources: SourcesConfig
    pdf: PdfConfig
    server: ServerConfig
    llm: LLMConfig
    ui: UIConfig
    # A default, unlike the sections above: a config.json from before v9.20.0
    # has no "skylab" and must still start.
    skylab: SkylabConfig = Field(default_factory=SkylabConfig)
    # Likewise: new in v10.29.0.
    lookout: LookoutConfig = Field(default_factory=LookoutConfig)
    # Likewise: new in v10.44.0.
    known: KnownConfig = Field(default_factory=KnownConfig)


CONFIG_PATH = PROJECT_ROOT / "config.json"

#: The tracked template. A missing default ``config.json`` is **created from
#: it automatically** at load (fresh checkout boots keyless with no setup
#: step), and the settings route uses its key order as the canonical
#: structure every save is written in.
EXAMPLE_CONFIG_PATH = (
    (CHECKOUT_ROOT / "config.example.json") if CHECKOUT_ROOT else PACKAGE_DIR / "config.example.json"
)

#: Optional sidecar naming the active config file — one absolute path on one
#: line. Written by the settings modal's "config file location" setting. A
#: sidecar rather than a config field because the pointer to the config can't
#: live inside the file it points at. Gitignored, like the config itself.
CONFIG_LOCATION_FILE = PROJECT_ROOT / ".config-location"


def active_config_path() -> Path:
    """The config file the app runs on — the sidecar's pick, or the default.

    Returns:
        The path named by ``CONFIG_LOCATION_FILE`` when the sidecar exists and
        is non-blank, else the default ``CONFIG_PATH`` (created from the
        example on first load — see :func:`load_settings`).
    """
    try:
        named = CONFIG_LOCATION_FILE.read_text(encoding="utf-8").strip()
    except FileNotFoundError:
        named = ""
    return Path(named).expanduser() if named else CONFIG_PATH


def load_settings(path: Path | None = None) -> Config:
    """Parse and validate a config file into a Settings object.

    A missing **default** ``config.json`` is created from the tracked example
    first (a fresh checkout boots keyless, no setup step); only a missing
    *sidecar-named* file is an error — the user pointed at something that
    isn't there.

    Args:
        path: The file to load; None (the default) loads the active config
            (see :func:`active_config_path`).

    Returns:
        The validated settings.

    Raises:
        FileNotFoundError: When a user-chosen config file doesn't exist.
    """
    path = path if path is not None else active_config_path()
    if path == CONFIG_PATH and not path.exists():
        # Installed, PROJECT_ROOT is a per-user directory that may not exist
        # yet — a first run has nothing there. In a checkout the repo root is
        # always present, so this is a no-op.
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8"), encoding="utf-8")
    try:
        raw = path.read_text()
    except FileNotFoundError:
        raise FileNotFoundError(f"config file {path} not found") from None
    settings = Config.model_validate_json(raw)
    if path != EXAMPLE_CONFIG_PATH:
        _add_missing_agents(settings)
    return settings


def _add_missing_agents(settings: Config) -> None:
    """Give a config file every agent the template defines, in memory.

    A ``config.json`` is copied from the template once and is never updated
    after that, so an agent added in a later release (the tutor, v8.14.0) is
    missing from every existing install. Without this, the feature using that
    agent fails with "no agent in config.llm.agents" until the user edits a
    file by hand, and an install from PyPI has no template diff to compare
    against. The file itself is left untouched; the next save from the
    settings modal writes the added entry out.

    An added agent takes the **model the user already chose for its tier**:
    the user's model for the first agent that shares the new agent's
    template model. For the tutor that is the lecturer. A user who moved the
    whole crew to Ollama therefore doesn't get one agent pointing at a vendor
    they never configured.

    Args:
        settings: The freshly validated config; extended in place.
    """
    template = Config.model_validate_json(EXAMPLE_CONFIG_PATH.read_text(encoding="utf-8"))
    have = {agent.id: agent for agent in settings.llm.agents}
    for entry in template.llm.agents:
        if entry.id in have:
            continue
        sibling = next(
            (
                have[other.id]
                for other in template.llm.agents
                if other.model == entry.model and other.id in have
            ),
            None,
        )
        model = sibling.model if sibling else entry.model
        settings.llm.agents.append(entry.model_copy(update={"model": model}))


config = load_settings()


def reload_config(path: Path | None = None) -> None:
    """Re-read the active config file into the shared ``config``, in place.

    The settings modal's write path: after the settings route rewrites the
    config file (or repoints the sidecar), this folds the fresh values into
    the **existing** ``config`` object field by field — every consumer holds
    the module-level ``config`` and reads its fields late (the codebase
    convention), so an in-place update is seen everywhere without a restart.
    Validation happens in :func:`load_settings`; on failure the shared object
    is left untouched.

    Args:
        path: The file to load; None (the default) re-reads the active config.

    Raises:
        FileNotFoundError: When the file doesn't exist.
        pydantic.ValidationError: When the file's contents are invalid —
            propagated so the caller can report it; ``config`` is unchanged.
    """
    fresh = load_settings(path)
    for field_name in Config.model_fields:
        setattr(config, field_name, getattr(fresh, field_name))
