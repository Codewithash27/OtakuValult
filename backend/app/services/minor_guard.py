"""Adult characters only: names and tags that point to a minor are refused everywhere."""

import re

# Exact tags that mark a minor. young_adult is intentionally not in this set.
BLOCKED_TAGS = frozenset(
    {
        "loli",
        "lolicon",
        "lolita",
        "shota",
        "shotacon",
        "child",
        "children",
        "kid",
        "kids",
        "toddler",
        "toddlercon",
        "baby",
        "infant",
        "kindergarten",
        "kindergartener",
        "elementary_school",
        "elementary_school_student",
        "middle_school",
        "middle_school_student",
        "high_school_student",
        "aged_down",
        "underage",
        "underaged",
        "preteen",
        "jailbait",
        "minor",
        "young",
        "young_girl",
        "young_boy",
        "young_male",
        "young_female",
        "teen",
        "teenage",
        "teenager",
        "child_on_child",
        "oppai_loli",
        "cub",
        "naruto",
        "naruto_uzumaki",
        "uzumaki_naruto",
        "boruto",
        "boruto_uzumaki",
        "uzumaki_boruto",
        "himawari",
        "himawari_uzumaki",
        "uzumaki_himawari",
    }
)


class QueryRejected(ValueError):
    pass


def tag_is_blocked(tag: str) -> bool:
    if tag in BLOCKED_TAGS:
        return True
    if tag.startswith(("loli", "shota", "lolicon", "shotacon", "underage")):
        return True
    return any(name in tag for name in ("naruto", "boruto", "himawari"))


BLOCK_TEXT = re.compile(
    r"loli|shota|naruto|boruto|himawari|underage|toddler|preteen|jailbait",
    re.IGNORECASE,
)
