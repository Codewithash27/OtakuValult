"""Character scenes, roles and the characters routes."""

from fastapi.testclient import TestClient

from app.main import app
from app.services import pornhwadb as phdb


# ---------- character scenes ----------

def _fake_series():
    cast = [{"id": 1, "name": "Lead"}, {"id": 2, "name": "Partner"}, {"id": 3, "name": "Other"}]
    ch = lambda i, start, tags, who, note="", end=None: {  # noqa: E731
        "id": i, "chapterStart": start, "chapterEnd": end, "description": note,
        "tags": [{"name": t} for t in tags], "characters": [cast[w - 1] for w in who],
    }
    return {
        "slug": "fake", "title": "Fake", "genreTags": [], "characters": cast,
        "chapters": [
            ch(1, 5, ["Kiss", "Missionary"], [1, 2], "First night", end=6),
            ch(2, 2, ["Blowjob"], [1, 3]),
            ch(3, 8, ["Rape"], [1, 2]),
            ch(4, 9, ["Missionary"], [1, 2], "She was drugged first"),
            ch(5, 10, ["Doggystyle"], [2, 3]),
            ch(6, 11, ["Kiss"], [1, 2], "with a kid watching"),
        ],
    }


def test_character_scenes_filters_and_sorts(monkeypatch):
    monkeypatch.setattr(phdb, "_find_series_raw", lambda slug: _fake_series() if slug == "fake" else None)
    monkeypatch.setattr(phdb, "_kept_out", lambda raw: False)
    out = phdb.character_scenes("fake", "1")
    assert out["name"] == "Lead"
    # sorted, only Lead's; minor wording (ch 11) dropped
    assert [(s["start"], s["end"]) for s in out["scenes"]] == [(2.0, None), (5.0, 6.0), (8.0, None), (9.0, None)]
    assert [w["name"] for w in out["scenes"][1]["with"]] == ["Partner"]
    assert out["scenes"][1]["acts"] == ["Kiss", "Missionary"]
    assert [s["warning"] for s in out["scenes"]] == [None, None, "Non-consent", "Non-consent"]  # tag, then wording
    assert "hidden" not in out
    assert phdb.character_scenes("fake", "99") is None
    assert phdb.character_scenes("nope", "1") is None


def test_character_scenes_blocked_title(monkeypatch):
    monkeypatch.setattr(phdb, "_find_series_raw", lambda slug: _fake_series())
    monkeypatch.setattr(phdb, "_kept_out", lambda raw: True)
    out = phdb.character_scenes("fake", "1")
    assert out["blocked"] is True and out["scenes"] == []


def test_consent_warning_labels():
    assert phdb._consent_warning({"blackmail", "sleep", "kiss"}, "") == "Blackmail, Sleeping"
    assert phdb._consent_warning({"kiss"}, "he raped her") == "Non-consent"
    assert phdb._consent_warning({"kiss"}, "sweet night") is None


def test_consent_wording_is_caught():
    for note in ["a little rapey", "he raped her", "non-con", "she was drugged", "while she was asleep"]:
        assert phdb._CONSENT_TEXT.search(note), note
    for note in ["grapes on the table", "her therapist", "consensual and sweet"]:
        assert not phdb._CONSENT_TEXT.search(note), note


def test_scene_partners_have_relations_and_links(monkeypatch):
    cast = [
        {"id": 1, "name": "Park Si-hoo", "role": "Main", "description": "The main character. Office worker."},
        {"id": 2, "name": "Choi Shia", "role": "Supporting", "description": "Si-hoo (MC)'s cheating wife."},
        {"id": 3, "name": "Lee Jeongwoo", "role": "Main", "description": "Antagonist, Playboy."},
        {"id": 4, "name": "Seo Mina", "role": "Supporting", "description": ""},
    ]
    ch = lambda start, who: {"chapterStart": start, "tags": [], "description": "",  # noqa: E731
                             "characters": [cast[w - 1] for w in who]}
    raw = {"slug": "s", "title": "S", "description": "", "genreTags": [], "characters": cast,
           "chapters": [ch(1, [1, 2]), ch(2, [3, 2]), ch(3, [4, 3])]}
    monkeypatch.setattr(phdb, "_find_series_raw", lambda slug: raw)
    monkeypatch.setattr(phdb, "_kept_out", lambda r: False)

    shia = phdb.character_scenes("s", "2")
    links = {w["name"]: w["link"] for s in shia["scenes"] for w in s["with"]}
    assert links == {"Park Si-hoo": "couple", "Lee Jeongwoo": "affair"}
    rel = {w["name"]: w["relation"] for s in shia["scenes"] for w in s["with"]}
    assert rel["Lee Jeongwoo"] == "Antagonist, Playboy"

    mina = phdb.character_scenes("s", "4")
    assert mina["scenes"][0]["with"][0]["link"] is None  # neither is married


def test_series_acts_marks_consent_warnings(monkeypatch):
    monkeypatch.setattr(phdb, "_find_series_raw", lambda slug: _fake_series())
    monkeypatch.setattr(phdb, "_kept_out", lambda raw: False)
    beats = {b["start"]: b.get("warning") for b in phdb.series_acts("fake")["beats"]}
    assert beats[5] is None and beats[8] == "Non-consent" and beats[9] == "Non-consent"


def test_series_acts_keeps_note_only_chapters(monkeypatch):
    raw = _fake_series()
    raw["chapters"] += [
        {"id": 7, "chapterStart": 12, "tags": [], "description": "Bathtub", "characters": [raw["characters"][0]]},
        {"id": 8, "chapterStart": 13, "tags": [], "description": "", "characters": []},
    ]
    monkeypatch.setattr(phdb, "_find_series_raw", lambda slug: raw)
    monkeypatch.setattr(phdb, "_kept_out", lambda r: False)
    starts = [b["start"] for b in phdb.series_acts("fake")["beats"]]
    assert 12 in starts and 13 not in starts  # a note counts; an empty record does not


def test_cast_relations_fill_gaps():
    people = {
        "Cha Jin-Hyuk": {"name": "Cha Jin-Hyuk", "role": "Main", "bio": "A man bored with his wife.", "relation": "lead"},
        "Hong Se-Young": {"name": "Hong Se-Young", "role": "Main", "bio": "She rejects her husband's offer.", "relation": "lead"},
        "Choi Seong-Hoon": {"name": "Choi Seong-Hoon", "role": "Supporting", "bio": "", "relation": ""},
        "Lee Ji-Hyun": {"name": "Lee Ji-Hyun", "role": "Supporting", "bio": "", "relation": "Seong-Hoon's wife"},
    }
    rel, owners = phdb._cast_relations(people)
    assert rel["Cha Jin-Hyuk"] == "Main character"
    assert rel["Hong Se-Young"] == "Cha Jin-Hyuk's wife"
    assert rel["Lee Ji-Hyun"] == "Choi Seong-Hoon's wife"
    assert rel["Choi Seong-Hoon"] == "Lee Ji-Hyun's husband"
    assert phdb._pair_link("Hong Se-Young", "Cha Jin-Hyuk", owners) == "couple"
    assert phdb._pair_link("Hong Se-Young", "Choi Seong-Hoon", owners) == "affair"


def test_character_routes_need_login():
    client = TestClient(app)
    assert client.get("/api/pornhwadb/series/x/characters").status_code == 401
    assert client.get("/api/pornhwadb/series/x/characters/1/scenes").status_code == 401
