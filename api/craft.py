"""Craft skills, the starter exercise library, and the plain-Python planner.

Code decides what to practice; Claude only writes prompts and judges writing.
"""

from __future__ import annotations

import datetime

SKILLS: list[tuple[str, str]] = [
    ("hooks", "Opening hooks"),
    ("scene", "Scene vs. summary"),
    ("dialogue", "Dialogue"),
    ("sensory", "Sensory detail and image"),
    ("dread", "Tension and dread"),
    ("pacing", "Pacing"),
    ("voice", "Point of view and voice"),
    ("desire", "Character desire"),
    ("endings", "Endings"),
    ("prose", "Sentence-level prose"),
]
SKILL_KEYS = [k for k, _ in SKILLS]
SKILL_LABELS = dict(SKILLS)
STATUS_SCORE = {"weak": 3, "unknown": 2, "developing": 1, "secure": 0}
RATINGS = ("missed", "partly", "nailed")


def _ex(id, skill, type, title, instructions, constraint, criterion, minutes):
    return {"id": id, "skill": skill, "type": type, "title": title, "instructions": instructions,
            "constraint": constraint, "criterion": criterion, "minutes": minutes, "source": "library"}


# Two hand-written exercises per skill to start (v1). Types: imitate, constrain,
# compress, expand, revise, pov-shift, dread.
EXERCISES: list[dict] = [
    _ex("hooks-five-lines", "hooks", "constrain", "Five first lines",
        "Pick one story idea. Write five different opening lines for it, each taking a different angle "
        "(a voice, an image, an action, a strange fact, a line of dialogue). Then choose the strongest and "
        "write the next 100 words.",
        "Each first line under 25 words.",
        "Each opening line raises a specific question the reader needs answered.", 10),
    _ex("hooks-borrow", "hooks", "imitate", "Borrow an opening",
        "Type out the first paragraph of the book you're reading. Then write an opening paragraph for your "
        "own horror, sci-fi or surreal story that copies its sentence structure exactly, sentence by "
        "sentence, with entirely new content.",
        "Same number of sentences, same shapes, new world.",
        "The new paragraph mirrors the model's structure while setting up its own world and an open question.", 15),
    _ex("scene-expand", "scene", "expand", "Summary into scene",
        "Take this line of summary: \"She told him the house had been sold.\" Turn it into a scene that "
        "happens in real time, with dialogue, gesture and setting. Make it about more than the house.",
        "About 300 words. The line itself may not appear.",
        "The key moment happens on the page, in real time, rather than being reported.", 15),
    _ex("scene-fast-forward", "scene", "compress", "Fast-forward, then stop",
        "Cover three days in summary (a crew adrift, a family waiting for a phone call, a town after the "
        "sky changed color), then drop into scene for the single moment that matters most.",
        "Summary under 120 words; scene about 150 words.",
        "The summary moves fast with telling specifics, and the shift into scene lands on the most important moment.", 15),
    _ex("dialogue-subtext", "dialogue", "constrain", "Subtext only",
        "Two characters argue about something small (the dishes, a parking spot, a strange noise in the "
        "vents) while really fighting about something else. Neither of them names the real issue.",
        "About 250 words. Use only \"said\" as a tag, or no tags.",
        "The real conflict is clear to the reader even though no one states it.", 10),
    _ex("dialogue-halve", "dialogue", "compress", "Half the dialogue",
        "Take a stretch of dialogue from one of your pieces (or write 300 words of it first). Cut it to "
        "half its length without losing any information the reader needs.",
        "Exactly half the original word count or less.",
        "Every remaining line does at least two jobs: information, character, or tension.", 10),
    _ex("sensory-no-sight", "sensory", "constrain", "No seeing",
        "Describe a place (a basement, a ship's hold, a hospital at 3 a.m., a forest that is slightly too "
        "quiet) through sound, smell, touch, taste and temperature only.",
        "About 200 words. No visual detail at all.",
        "The place is vivid and specific without a single visual detail.", 10),
    _ex("sensory-imitate", "sensory", "imitate", "Steal the shape of an image",
        "Copy three sentences of physical description from the book you're reading. Under each, write your "
        "own sentence with exactly the same structure, describing a setting from your own genre.",
        "Three pairs of sentences, same grammar, new content.",
        "Each new sentence matches its model's structure and gives a concrete, surprising image.", 10),
    _ex("dread-offstage", "dread", "dread", "The threat stays offstage",
        "Write a scene where fear builds steadily, but the threat is never shown or named. Use what the "
        "character hears, notices, and avoids looking at.",
        "About 300 words. The threat never appears and is never named.",
        "Fear rises steadily through the scene, and the threat is never shown or named.", 15),
    _ex("dread-wrong-detail", "dread", "dread", "One wrong detail",
        "Write an ordinary domestic scene: breakfast, a commute, a bedtime routine. Place one detail that is "
        "slightly wrong. The character doesn't notice it. The reader should.",
        "About 250 words. The narration never points at the detail.",
        "The wrong detail is placed so the reader notices it and dread builds, without the narration flagging it.", 10),
    _ex("pacing-rhythm", "pacing", "constrain", "Sentence length as speed",
        "Write a chase, escape or fall. As the tension rises, the sentences get shorter. At the moment of "
        "release, write one long sentence.",
        "About 200 words.",
        "Sentence rhythm clearly tracks the rise and release of tension.", 10),
    _ex("pacing-move-reveal", "pacing", "revise", "Move the reveal",
        "Take one of your earlier pieces that has a reveal or turn. Move it much earlier or much later, and "
        "rewrite whatever you must so the piece still holds together.",
        "A structural change, not a polish.",
        "The new placement changes what the reader feels, and the piece still holds together.", 15),
    _ex("voice-other-eyes", "voice", "pov-shift", "Other eyes",
        "Retell one of your earlier pieces (or a scene from the book you're reading) from a different "
        "character's point of view, in first person.",
        "About 250 words.",
        "The new narrator's voice is distinct in word choice, in what they notice, and in what they misjudge.", 15),
    _ex("voice-unreliable", "voice", "constrain", "The narrator doesn't see it",
        "A narrator describes an event and believes one thing about it. The reader should come to understand "
        "something darker that the narrator never admits.",
        "About 250 words, first person.",
        "The reader sees past the narrator's interpretation without the narrator ever stating the truth.", 15),
    _ex("desire-blocked", "desire", "constrain", "Want, block, change",
        "A character wants something concrete in this scene: an object, a yes, a way out. Something blocks "
        "them. End with them getting it or not, and changed either way.",
        "About 300 words. Make the want clear in the first 75.",
        "The character's want is clear early and drives every action in the scene.", 15),
    _ex("desire-revise", "desire", "revise", "Give them a want",
        "Take an earlier piece where the main character mostly watches or reacts. Rewrite its opening so "
        "they want something specific and act on it.",
        "Rewrite the first 150 to 200 words.",
        "The rewrite gives the protagonist a specific, active desire that shapes the scene.", 15),
    _ex("endings-image", "endings", "constrain", "End on an image",
        "Write a complete very short story. The final sentence must be a concrete image, not an explanation "
        "or a moral.",
        "About 250 words.",
        "The final image resonates with the whole story, and nothing is explained after it.", 15),
    _ex("endings-cut", "endings", "revise", "Cut the last paragraph",
        "Take one of your finished pieces. Delete its last paragraph. Write a new ending of no more than "
        "three sentences.",
        "Three sentences maximum.",
        "The new ending is sharper and trusts the reader more than the old one.", 10),
    _ex("prose-halve", "prose", "compress", "Half the words",
        "Take 200 words of your own earlier writing and cut them to 100, keeping all the meaning. Swap weak "
        "verb and adverb pairs for strong verbs.",
        "Exactly 100 words or fewer.",
        "The same content survives in half the words, with stronger verbs and nothing lost.", 10),
    _ex("prose-variations", "prose", "imitate", "Ten ways to say it",
        "Take one sentence from your own story. Rewrite it ten ways: change the order, the length, the voice, "
        "the verb, the point of entry. (Erasmus did this 195 times.)",
        "Ten versions, each a different structure.",
        "The versions are genuinely different structures, and the best is better than the original.", 10),
]
EXERCISES_BY_ID = {e["id"]: e for e in EXERCISES}

# Used when no Anthropic key is configured (local dev, tests) or the model refuses.
FALLBACK_PROMPTS: dict[str | None, dict] = {
    "hooks": {"text": "A lighthouse keeper receives a letter postmarked from tomorrow. Begin the story at the moment she decides not to open it.", "constraint": "Under 300 words.", "criterion": "The first sentence raises a question the reader needs answered."},
    "scene": {"text": "Two astronauts on a failing station must decide who goes down in the only pod. Write the moment the decision is made.", "constraint": "Stay in real time: no summary.", "criterion": "The decision happens on the page, in scene."},
    "dialogue": {"text": "A mother and her adult son clean out a house where something lived in the walls. They talk about anything but that.", "constraint": "At least half the piece is dialogue.", "criterion": "What matters most is never said aloud."},
    "sensory": {"text": "A town where it has been dusk for eleven days. Someone walks to the store.", "constraint": "One sensory detail per paragraph, no two from the same sense in a row.", "criterion": "The strangeness comes through concrete sensory detail, not explanation."},
    "dread": {"text": "A babysitter notices the children's drawings all include a figure she doesn't recognize.", "constraint": "Never describe the figure directly.", "criterion": "Dread builds without the threat being shown."},
    "pacing": {"text": "An elevator stops between floors. When the doors open, the floor is not one the building has.", "constraint": "Under 300 words.", "criterion": "The pace slows and speeds deliberately to control tension."},
    "voice": {"text": "Write the night of a home invasion from the point of view of the house.", "constraint": "First person.", "criterion": "The narrator's voice is distinct and consistent."},
    "desire": {"text": "A colonist on a terraformed moon wants one thing from Earth that no one will send.", "constraint": "Name what they want in the first paragraph.", "criterion": "The character's desire drives every choice in the piece."},
    "endings": {"text": "Someone finally finds the source of the hum everyone in the city hears.", "constraint": "End on a concrete image.", "criterion": "The ending resonates without explaining itself."},
    "prose": {"text": "A museum guard notices one painting has changed overnight.", "constraint": "No adverbs, no forms of 'to be'.", "criterion": "Every sentence earns its place, with strong verbs and varied rhythm."},
    None: {"text": "Free write: follow whatever has been nagging at you this week, and let it get strange.", "constraint": "No constraint today.", "criterion": "You wrote."},
}


# ---------- craft record ----------

def compute_status(evidence: list[dict]) -> str:
    """Status from tutor ratings (newest last). Self-ratings never change status."""
    tutor = [e for e in evidence if e.get("source") == "tutor"]
    if not tutor:
        return "unknown"
    last5, last3 = tutor[-5:], tutor[-3:]
    nailed = [e for e in last5 if e["rating"] == "nailed"]
    if len(nailed) >= 3 and len({e.get("type") or "prompt" for e in nailed}) >= 2:
        return "secure"
    if sum(e["rating"] == "missed" for e in last3) >= 2:
        return "weak"
    return "developing"


def add_evidence(skill_doc: dict | None, item: dict, keep: int = 20) -> dict:
    doc = dict(skill_doc or {})
    evidence = list(doc.get("evidence") or []) + [item]
    # Keep the last `keep` of each source so self-ratings never push out tutor ones.
    tutor = [e for e in evidence if e.get("source") == "tutor"][-keep:]
    other = [e for e in evidence if e.get("source") != "tutor"][-keep:]
    evidence = sorted(tutor + other, key=lambda e: (e.get("date") or "", e.get("at") or ""))
    doc["evidence"] = evidence
    doc["status"] = compute_status(evidence)
    last = doc.get("last_practiced")
    if not last or item["date"] > last:
        doc["last_practiced"] = item["date"]
    return doc


# ---------- planner ----------

def skill_scores(skills: dict[str, dict], today: str) -> dict[str, int]:
    d = datetime.date.fromisoformat(today)
    scores = {}
    for key in SKILL_KEYS:
        doc = skills.get(key) or {}
        status = doc.get("status", "unknown")
        last = doc.get("last_practiced")
        since = (d - datetime.date.fromisoformat(last)).days if last else 5
        scores[key] = STATUS_SCORE.get(status, 2) + min(5, max(0, since))
    return scores


def choose_skills(skills: dict[str, dict], today: str, avoid: set[str] | None = None, n: int = 2) -> list[str]:
    """Highest score first, ties broken by the fixed order; never yesterday's skills."""
    scores = skill_scores(skills, today)
    avoid = avoid or set()
    order = sorted(SKILL_KEYS, key=lambda k: (-scores[k], SKILL_KEYS.index(k)))
    picks = [k for k in order if k not in avoid] or order
    return picks[:n]


def choose_exercise(skill: str, used_counts: dict[str, int], last_used: dict[str, str]) -> dict:
    """Least-used library exercise for the skill, then least recently used."""
    options = [e for e in EXERCISES if e["skill"] == skill]
    options.sort(key=lambda e: (used_counts.get(e["id"], 0), last_used.get(e["id"], ""), e["id"]))
    return options[0]
