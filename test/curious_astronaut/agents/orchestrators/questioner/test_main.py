"""Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.

Description:
The questioner (agents/orchestrators/questioner): the prompt's numbered
sentences, and the check that keeps every quote a sentence it was given,
each in one question. Scripted models only; no network.

Authors:
Charles Patrick James <charles.patrick.james@gmail.com>
"""

from __future__ import annotations

from pydantic_ai.messages import ModelResponse, ToolCallPart
from pydantic_ai.models.function import FunctionModel

from curious_astronaut.agents.orchestrators import questioner

TARGET = questioner.Target(title="Playing Atari", since="2026-11-01", until="2026-12-19")
PAPERS = [
    questioner.OpenPaper(id="CorpusId:1", title="Offline DQN", pub_date="2026-12-01", sentences=[
        questioner.Sentence(id=1, text="Sample efficiency remains poor.", section="6 Limitations"),
        questioner.Sentence(id=2, text="We plan to study long horizons.", section="6 Limitations"),
    ]),
    questioner.OpenPaper(id="CorpusId:2", title="World models again", relation="related",
                         sentences=[questioner.Sentence(id=3, text="Long horizons stay hard.",
                                                        section="Conclusion")]),
]


def answer(info, args: dict) -> ModelResponse:
    """A model response that returns ``args`` as the agent's structured output."""
    return ModelResponse(parts=[ToolCallPart(tool_name=info.output_tools[0].name, args=args)])


def test_the_prompt_lists_each_papers_numbered_sentences_and_its_kind():
    seen: list[str] = []

    def model(messages, info):
        seen.append(messages[-1].parts[-1].content)
        return answer(info, {"questions": []})

    with questioner.question_agent.override(model=FunctionModel(model)):
        assert questioner.ask(TARGET, PAPERS) == []
    prompt = seen[0]
    assert "Paper: Playing Atari" in prompt and "Window: 2026-11-01 to 2026-12-19" in prompt
    assert "CITES | Offline DQN (2026-12-01)\n  [1] Sample efficiency remains poor." in prompt
    assert "RELATED | World models again\n  [3] Long horizons stay hard." in prompt


def test_questions_keep_real_sentences_once_and_quote_each_paper_once():
    draft = questioner.Draft(questions=[
        questioner.DraftQuestion(question=" Can long horizons be learned? ", summary="Hard.",
                                 sentence_ids=[2, 3, 99]),
        # Sentence 2 is taken; 1 is new, from the same paper as 2.
        questioner.DraftQuestion(question="Sample efficiency?", summary="Poor.",
                                 sentence_ids=[2, 1]),
        questioner.DraftQuestion(question="Nothing real", summary="None.", sentence_ids=[42]),
    ])
    found = questioner.verify(draft, PAPERS)
    assert [question.question for question in found] == ["Can long horizons be learned?",
                                                         "Sample efficiency?"]
    assert [(raiser.paper_id, raiser.quote) for raiser in found[0].raisers] == [
        ("CorpusId:1", "We plan to study long horizons."),
        ("CorpusId:2", "Long horizons stay hard."),
    ]
    assert found[0].raisers[1].section == "Conclusion"
    assert [raiser.quote for raiser in found[1].raisers] == ["Sample efficiency remains poor."]


def test_no_sentences_means_no_call():
    def model(messages, info):  # pragma: no cover - must not run
        raise AssertionError("called")

    empty = [questioner.OpenPaper(id="CorpusId:9", title="Quiet", sentences=[])]
    with questioner.question_agent.override(model=FunctionModel(model)):
        assert questioner.ask(TARGET, empty) == []
