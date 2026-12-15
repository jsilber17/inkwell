from api import ai, craft


def ev(rating, type="constrain", source="tutor", date="2026-12-01"):
    return {"rating": rating, "type": type, "source": source, "date": date}


def test_status_rules():
    assert craft.compute_status([]) == "unknown"
    assert craft.compute_status([ev("partly")]) == "developing"
    assert craft.compute_status([ev("missed"), ev("partly"), ev("missed")]) == "weak"
    three_one_type = [ev("nailed")] * 3
    assert craft.compute_status(three_one_type) == "developing"
    assert craft.compute_status([ev("nailed"), ev("nailed", "imitate"), ev("nailed")]) == "secure"
    assert craft.compute_status([ev("nailed", source="self")] * 5) == "unknown"


def test_planner_prefers_weak_and_stale_and_avoids_yesterday():
    skills = {"dialogue": {"status": "weak", "last_practiced": "2026-12-14"},
              "hooks": {"status": "secure", "last_practiced": "2026-12-14"}}
    picks = craft.choose_skills(skills, "2026-12-15", n=2)
    # Unknown, never practiced: 2 + 5 = 7 beats weak practiced yesterday: 3 + 1 = 4.
    assert picks == ["scene", "sensory"]
    assert craft.choose_skills(skills, "2026-12-15", avoid={"scene"}, n=1) == ["sensory"]


def test_library_shape():
    assert len(craft.EXERCISES) == 20
    for key in craft.SKILL_KEYS:
        mine = [e for e in craft.EXERCISES if e["skill"] == key]
        assert len(mine) == 2
    assert set(craft.FALLBACK_PROMPTS) == set(craft.SKILL_KEYS) | {None}


def test_quote_check_is_forgiving_about_typography():
    body = "She said, “Don’t open it.”  Then\nnothing."
    assert ai.quote_in('"Don\'t open it."', body)
    assert ai.quote_in("Then nothing", body)
    assert not ai.quote_in("open the door", body)


def test_cost():
    assert ai.cost_usd({"input_tokens": 1_000_000, "output_tokens": 100_000}) == 6.0
