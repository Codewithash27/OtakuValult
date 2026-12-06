from collections import Counter
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.core.auth import require_user
from app.services import pornhwadb as phdb
from app.services.image_proxy import register_search_image_urls

router = APIRouter()


@router.get("/pornhwadb/status")
async def pornhwadb_status() -> dict:
    return phdb.catalogue_status()


@router.get("/pornhwadb/charts")
async def pornhwadb_charts(
    sort: str = Query("top-rated", pattern="^(top-rated|trending|recent)$"),
    page: int = Query(1, ge=1, le=500),
    limit: int = Query(24, ge=1, le=50),
    tag: str | None = Query(None, max_length=80),
    heat: str | None = Query(None, pattern="^(soft|steamy|explicit)$"),
    room: str | None = Query(None, pattern="^(" + "|".join(phdb.SIN_ROOMS) + ")$"),
    also: str | None = Query(None, pattern="^(" + "|".join(phdb.SIN_ROOMS) + ")$"),
    act: str | None = Query(None, max_length=40),
) -> dict:
    if not phdb.is_configured():
        raise HTTPException(
            status_code=503,
            detail="PornhwaDB export not found. Place pornhwa-export.json on the server (see backend/data/README.md).",
        )
    out = phdb.chart_page(sort=sort, page=page, limit=limit, tag=tag, heat=heat, room=room, also=also, act=act)
    register_search_image_urls([i["coverImage"] for i in out.get("items") or [] if i.get("coverImage")])
    return out


@router.get("/pornhwadb/charts/tags")
async def pornhwadb_chart_tags(
    sort: str = Query("top-rated", pattern="^(top-rated|trending|recent)$"),
    limit: int = Query(48, ge=1, le=80),
    heat: str | None = Query(None, pattern="^(soft|steamy|explicit)$"),
) -> dict:
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    return {"sort": sort, "heat": heat, "tags": phdb.chart_tag_counts(sort=sort, limit=limit, heat=heat)}


@router.get("/pornhwadb/charts/membership")
async def pornhwadb_chart_membership(
    sort: str = Query("top-rated", pattern="^(top-rated|trending|recent)$"),
) -> dict:
    """Titles already counted by the chart, so shelf adds are not counted twice."""
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    found = phdb.chart_membership(sort)
    return {"sort": sort, **found}


@router.get("/pornhwadb/search")
async def pornhwadb_search(
    q: str = Query(..., min_length=2, max_length=120),
    limit: int = Query(25, ge=1, le=50),
) -> dict:
    if not phdb.is_configured():
        raise HTTPException(
            status_code=503,
            detail="PornhwaDB export not found. Place pornhwa-export.json on the server (see backend/data/README.md).",
        )
    items = phdb.search_series(q, limit=limit)
    return {"query": q, "items": items}


def _title_key(title: str) -> str:
    """Lower-case alphanumerics only, so "Mom's Friend" matches "Moms Friend"."""
    return re.sub(r"[^a-z0-9]", "", title.lower())


class TagLookup(BaseModel):
    slugs: list[str] = Field(default_factory=list, max_length=2000)
    titles: list[str] = Field(default_factory=list, max_length=2000)


@router.post("/pornhwadb/tags")
async def pornhwadb_tags(body: TagLookup) -> dict:
    """Catalogue tags for shelf items, matched by slug or (alternative) title."""
    if not phdb.is_configured():
        return {"bySlug": {}, "byTitle": {}}
    want_slugs = {s.strip().lower() for s in body.slugs if s.strip()}
    want_titles = {k for k in map(_title_key, body.titles) if k}
    by_slug: dict[str, list[str]] = {}
    by_title: dict[str, list[str]] = {}
    for row in phdb.search_all_public():
        tags = row.get("tags") or []
        slug = str(row.get("slug") or "").lower()
        if slug in want_slugs:
            by_slug[slug] = tags
        for name in [row.get("title"), *(row.get("alternativeTitles") or [])]:
            key = _title_key(str(name or ""))
            if key in want_titles and key not in by_title:
                by_title[key] = tags
    return {"bySlug": by_slug, "byTitle": by_title}


@router.get("/pornhwadb/series/{slug}")
async def pornhwadb_series(slug: str) -> dict:
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    row = phdb.get_series(slug)
    if not row:
        raise HTTPException(status_code=404, detail="Series not found in export")
    return row


@router.get("/pornhwadb/series/{slug}/similar")
async def pornhwadb_series_similar(slug: str, limit: int = Query(10, ge=1, le=20)) -> dict:
    """Similar storyline (RAG embeddings) and shared-tag titles for a catalogue series."""
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    target = phdb.get_series(slug)
    if not target:
        raise HTTPException(status_code=404, detail="Series not found in export")

    def card(row: dict) -> dict:
        return {
            "slug": row.get("slug"),
            "title": row.get("title"),
            "coverImage": row.get("coverImage"),
            "averageRating": row.get("averageRating"),
            "tags": (row.get("tags") or [])[:3],
        }

    storyline: list[dict] = []
    from app.services.rag_service import rag_service

    if rag_service._ensure_index_loaded() and rag_service._embeddings is not None and rag_service._metadata:
        meta = rag_service._metadata
        idx = next((i for i, m in enumerate(meta) if str(m.get("slug") or "").lower() == slug.lower()), None)
        if idx is not None:
            scores = rag_service._embeddings @ rag_service._embeddings[idx]
            for j in scores.argsort()[::-1]:
                if int(j) == idx:
                    continue
                row = phdb.get_series(str(meta[int(j)].get("slug") or ""))
                if row:
                    storyline.append(card(row))
                if len(storyline) >= limit:
                    break

    seen = {slug.lower(), *(s["slug"].lower() for s in storyline if s.get("slug"))}
    target_tags = {t.lower() for t in target.get("tags") or []}
    tagged: list[tuple[float, dict]] = []
    if target_tags:
        for row in phdb.search_all_public():
            s = str(row.get("slug") or "").lower()
            if s in seen:
                continue
            tags = {t.lower() for t in row.get("tags") or []}
            overlap = len(tags & target_tags)
            if overlap:
                jaccard = overlap / len(tags | target_tags)
                tagged.append((jaccard + (row.get("averageRating") or 0) * 0.02, row))
    tagged.sort(key=lambda x: x[0], reverse=True)
    shared = [card(r) for _, r in tagged[:limit]]
    same_kink = phdb.same_kink_series(
        slug,
        limit=limit,
        exclude={s["slug"] for s in storyline if s.get("slug")},
    )

    register_search_image_urls(
        [c["coverImage"] for c in storyline + shared + same_kink if c.get("coverImage")]
    )
    return {"storyline": storyline, "sharedTags": shared, "sameKink": same_kink}


@router.get("/pornhwadb/series/{slug}/acts")
async def pornhwadb_series_acts(slug: str) -> dict:
    """Chapter-by-chapter sex acts from the export. School-tagged series return no beats."""
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    row = phdb.series_acts(slug)
    if row is None:
        raise HTTPException(status_code=404, detail="Series not found in export")
    return row


@router.get("/pornhwadb/series/{slug}/images")
async def pornhwadb_series_images(slug: str) -> dict:
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    if not phdb.get_series(slug):
        raise HTTPException(status_code=404, detail="Series not found in export")
    out = phdb.series_images(slug)
    register_search_image_urls([i["url"] for i in out.get("items") or [] if i.get("url")])
    return out


def _role(value: object) -> str:
    low = str(value or "").lower()
    return low if low in ("main", "supporting") else "unknown"


@router.get("/pornhwadb/series/{slug}/characters", dependencies=[Depends(require_user)])
async def pornhwadb_series_characters(slug: str) -> dict:
    """Cast of a catalogue series with role, main partners and the number of visible scenes."""
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    raw = phdb.raw_series(slug)
    if not raw:
        raise HTTPException(status_code=404, detail="Series not found in export")
    items = []
    for c in raw.get("characters") or []:
        name = str((c.get("name") if isinstance(c, dict) else "") or "").strip()
        if not name:
            continue
        ref = str(c.get("id"))
        # Same filter as the scene list, so the count on the card matches the panel.
        row = phdb.character_scenes(slug, ref) or {}
        scenes = row.get("scenes") or []
        partners = Counter(w["name"] for s in scenes for w in s["with"])
        items.append(
            {
                "id": ref,
                "name": name,
                "role": _role(c.get("role")),
                "altNames": [str(n) for n in c.get("alternativeNames") or []],
                "image": c.get("image"),
                "description": c.get("description") or None,
                "sceneCount": len(scenes),
                "firstChapter": scenes[0]["start"] if scenes else None,
                "relation": row.get("relation") or "",
                "topPartners": [{"name": n, "count": k} for n, k in partners.most_common(3)],
            }
        )
    items.sort(key=lambda c: (c["role"] != "main", -c["sceneCount"], c["name"].lower()))
    register_search_image_urls([c["image"] for c in items if c["image"]])
    return {"items": items}


@router.get("/pornhwadb/series/{slug}/characters/{character_id}/scenes", dependencies=[Depends(require_user)])
async def pornhwadb_character_scenes(slug: str, character_id: str) -> dict:
    """Chapters where one character has a scene record, with acts, partners and roles."""
    if not phdb.is_configured():
        raise HTTPException(status_code=503, detail="PornhwaDB export not configured")
    row = phdb.character_scenes(slug, character_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Character not found in this series")
    images = [row.get("image")] + [w.get("image") for s in row.get("scenes") or [] for w in s["with"]]
    register_search_image_urls([u for u in images if u])
    return row
