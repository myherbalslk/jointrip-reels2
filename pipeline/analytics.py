"""Collect performance numbers for recent posts from YouTube, Facebook, TikTok.

Writes:
  analytics/latest.json   – raw numbers per post + channel totals
  analytics/report.md     – human/Claude-readable summary (used to plan the next video)
  analytics/history/<date>.json – daily snapshot (follower growth over time)
And sends the report to Telegram.

Usage: python pipeline/analytics.py [--no-telegram]
"""
from __future__ import annotations

import datetime as dt
import pathlib
import statistics
import sys
from collections import defaultdict

import requests

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import ANALYTICS, POSTS_FILE, env, log, read_json, tg_message, today, write_json  # noqa: E402
from publish import GRAPH, youtube_creds  # noqa: E402

LOOKBACK_DAYS = 30


def _num(x):
    try:
        return int(x)
    except (TypeError, ValueError):
        return 0


# ---------------------------------------------------------------- YouTube
def youtube_stats(posts: list[dict]) -> tuple[dict, dict]:
    creds = youtube_creds()
    ids = [p["platforms"]["youtube"]["id"] for p in posts if "youtube" in p.get("platforms", {})]
    if not creds:
        return {}, {}
    from googleapiclient.discovery import build

    yt = build("youtube", "v3", credentials=creds, cache_discovery=False)
    out: dict[str, dict] = {}
    channel = {}
    try:
        ch = yt.channels().list(part="statistics", mine=True).execute()["items"][0]["statistics"]
        channel = {"subscribers": _num(ch.get("subscriberCount")), "total_views": _num(ch.get("viewCount"))}
    except Exception as e:
        log("[yt] channel stats failed", e)
    for i in range(0, len(ids), 50):
        batch = ids[i : i + 50]
        if not batch:
            continue
        resp = yt.videos().list(part="statistics,status", id=",".join(batch)).execute()
        for it in resp.get("items", []):
            s = it["statistics"]
            out[it["id"]] = {
                "views": _num(s.get("viewCount")),
                "likes": _num(s.get("likeCount")),
                "comments": _num(s.get("commentCount")),
                "privacy": it.get("status", {}).get("privacyStatus"),
            }
    # retention (needs yt-analytics.readonly scope – optional)
    if ids:
        try:
            ya = build("youtubeAnalytics", "v2", credentials=creds, cache_discovery=False)
            start = (dt.date.today() - dt.timedelta(days=LOOKBACK_DAYS + 2)).isoformat()
            rep = ya.reports().query(
                ids="channel==MINE",
                startDate=start,
                endDate=dt.date.today().isoformat(),
                metrics="averageViewDuration,averageViewPercentage,subscribersGained,shares",
                dimensions="video",
                filters="video==" + ",".join(ids[:200]),
            ).execute()
            for row in rep.get("rows", []):
                vid, avd, avp, subs, shares = row
                out.setdefault(vid, {}).update(
                    {"avg_view_sec": round(avd, 1), "avg_view_pct": round(avp, 1), "subs_gained": _num(subs), "shares": _num(shares)}
                )
        except Exception as e:
            log("[yt] analytics API skipped:", str(e)[:200])
    return out, channel


# ---------------------------------------------------------------- Facebook
FB_METRICS = ["blue_reels_play_count", "post_impressions_unique", "post_video_avg_time_watched", "post_video_followers", "post_video_social_actions"]


def facebook_stats(posts: list[dict]) -> tuple[dict, dict]:
    page, token = env("FB_PAGE_ID"), env("FB_PAGE_TOKEN")
    if not (page and token):
        return {}, {}
    channel = {}
    try:
        r = requests.get(f"{GRAPH}/{page}", params={"fields": "followers_count,fan_count", "access_token": token}, timeout=30).json()
        channel = {"followers": _num(r.get("followers_count")), "likes": _num(r.get("fan_count"))}
    except Exception as e:
        log("[fb] page stats failed", e)
    out = {}
    for p in posts:
        fb = p.get("platforms", {}).get("facebook")
        if not fb:
            continue
        vid = fb["id"]
        m: dict = {}
        try:
            r = requests.get(
                f"{GRAPH}/{vid}",
                params={"fields": "likes.summary(true).limit(0),comments.summary(true).limit(0)", "access_token": token},
                timeout=30,
            ).json()
            m["likes"] = _num(r.get("likes", {}).get("summary", {}).get("total_count"))
            m["comments"] = _num(r.get("comments", {}).get("summary", {}).get("total_count"))
        except Exception as e:
            log("[fb] fields failed", e)
        for metric in FB_METRICS:  # one by one: an unsupported metric must not kill the rest
            try:
                r = requests.get(f"{GRAPH}/{vid}/video_insights", params={"metric": metric, "access_token": token}, timeout=30).json()
                for d in r.get("data", []):
                    val = d.get("values", [{}])[0].get("value")
                    if isinstance(val, dict):
                        val = sum(v for v in val.values() if isinstance(v, (int, float)))
                    m[d["name"]] = val
            except Exception:
                pass
        m["views"] = _num(m.get("blue_reels_play_count"))
        if m.get("post_video_avg_time_watched"):
            m["avg_view_sec"] = round(_num(m["post_video_avg_time_watched"]) / 1000, 1)
        out[vid] = m
    return out, channel


# ---------------------------------------------------------------- TikTok
def tiktok_stats(posts: list[dict]) -> tuple[dict, dict]:
    try:
        from publish import tiktok_access_token

        token = tiktok_access_token()
    except Exception as e:
        log("[tiktok] token failed", e)
        return {}, {}
    if not token:
        return {}, {}
    h = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    channel = {}
    try:
        r = requests.get("https://open.tiktokapis.com/v2/user/info/", params={"fields": "follower_count,likes_count,video_count"}, headers=h, timeout=30).json()
        u = r.get("data", {}).get("user", {})
        channel = {"followers": _num(u.get("follower_count")), "likes": _num(u.get("likes_count")), "videos": _num(u.get("video_count"))}
    except Exception as e:
        log("[tiktok] user info failed", e)
    videos = []
    try:
        cursor = None
        for _ in range(3):
            body = {"max_count": 20}
            if cursor:
                body["cursor"] = cursor
            r = requests.post(
                "https://open.tiktokapis.com/v2/video/list/",
                params={"fields": "id,title,create_time,view_count,like_count,comment_count,share_count,duration"},
                headers=h,
                json=body,
                timeout=30,
            ).json()
            data = r.get("data", {})
            videos += data.get("videos", [])
            if not data.get("has_more"):
                break
            cursor = data.get("cursor")
    except Exception as e:
        log("[tiktok] video list failed", e)
    # match TikTok videos to our posts by date (posted the same day, SL time)
    by_date = defaultdict(list)
    for v in videos:
        d = (dt.datetime.utcfromtimestamp(v["create_time"]) + dt.timedelta(hours=5, minutes=30)).date().isoformat()
        by_date[d].append(v)
    out = {}
    for p in posts:
        cands = by_date.get(p["date"], [])
        if cands:
            v = max(cands, key=lambda x: x.get("view_count", 0))
            out[p["date"]] = {
                "id": v["id"],
                "views": _num(v.get("view_count")),
                "likes": _num(v.get("like_count")),
                "comments": _num(v.get("comment_count")),
                "shares": _num(v.get("share_count")),
            }
    return out, channel


# ---------------------------------------------------------------- report
def score(m: dict) -> float:
    """One number to rank videos: reach + engagement + retention."""
    v = m["views"]
    eng = m["likes"] + 2 * m["comments"] + 3 * m["shares"]
    ret = m.get("avg_view_pct") or 0
    return round(v + 8 * eng + v * (ret / 100), 1)


def build_report(rows: list[dict], channels: dict, prev: dict | None) -> str:
    lines = [f"📊 JoinTrip Reels report – {today()}", ""]
    lines.append("👥 Followers")
    for plat, key in (("YouTube", "youtube"), ("Facebook", "facebook"), ("TikTok", "tiktok")):
        c = channels.get(key) or {}
        n = c.get("subscribers", c.get("followers"))
        if n is None:
            lines.append(f"  {plat}: not connected")
            continue
        before = ((prev or {}).get("channels", {}).get(key) or {})
        b = before.get("subscribers", before.get("followers"))
        delta = f" ({n - b:+d} since last report)" if isinstance(b, int) else ""
        lines.append(f"  {plat}: {n}{delta}")
    lines.append("")
    if not rows:
        lines.append("No published videos yet.")
        return "\n".join(lines)

    last7 = [r for r in rows if r["date"] >= (dt.date.fromisoformat(today()) - dt.timedelta(days=7)).isoformat()]
    tv = sum(r["total"]["views"] for r in last7)
    lines.append(f"🎬 Last 7 days: {len(last7)} videos, {tv:,} views total")
    lines.append("")
    ranked = sorted(rows, key=lambda r: r["score"], reverse=True)
    lines.append("🏆 Best videos (last 30 days)")
    for r in ranked[:5]:
        t = r["total"]
        ret = f", {r['total'].get('avg_view_pct')}% watched" if r["total"].get("avg_view_pct") else ""
        lines.append(f"  • {r['date']} [{r['pillar']}/{r['hook_type']}] {t['views']:,} views, {t['likes']} likes, {t['comments']} comments{ret}")
        lines.append(f"    “{r['hook_text']}”")
    if len(ranked) > 5:
        lines.append("")
        lines.append("🥶 Weakest")
        for r in ranked[-3:]:
            lines.append(f"  • {r['date']} [{r['pillar']}/{r['hook_type']}] {r['total']['views']:,} views – “{r['hook_text']}”")

    def group(key):
        g = defaultdict(list)
        for r in rows:
            vals = r.get(key)
            for v in vals if isinstance(vals, list) else [vals]:
                g[v or "?"].append(r["score"])
        return sorted(((k, statistics.mean(v), len(v)) for k, v in g.items()), key=lambda x: -x[1])

    for title, key in (("Formats", "pillar"), ("Hook types", "hook_type"), ("Locations", "sets"), ("Characters", "characters")):
        lines.append("")
        lines.append(f"📈 {title} (avg score, n)")
        for k, avg, n in group(key)[:8]:
            lines.append(f"  {k}: {avg:,.0f} (n={n})")

    durs = [(r["duration"], r["total"].get("avg_view_pct")) for r in rows if r.get("duration") and r["total"].get("avg_view_pct")]
    if durs:
        lines.append("")
        lines.append("⏱️ Length vs % watched: " + ", ".join(f"{d:.0f}s→{p}%" for d, p in sorted(durs)[:10]))
    return "\n".join(lines)


def main() -> None:
    posts = read_json(POSTS_FILE, [])
    cutoff = (dt.date.fromisoformat(today()) - dt.timedelta(days=LOOKBACK_DAYS)).isoformat()
    recent = [p for p in posts if p.get("date", "") >= cutoff]

    yt, yt_ch = youtube_stats(recent)
    fb, fb_ch = facebook_stats(recent)
    tt, tt_ch = tiktok_stats(recent)
    channels = {"youtube": yt_ch, "facebook": fb_ch, "tiktok": tt_ch}

    rows = []
    for p in recent:
        per = {}
        if "youtube" in p["platforms"]:
            per["youtube"] = yt.get(p["platforms"]["youtube"]["id"], {})
        if "facebook" in p["platforms"]:
            per["facebook"] = fb.get(p["platforms"]["facebook"]["id"], {})
        if p["date"] in tt:
            per["tiktok"] = tt[p["date"]]
        total = {k: sum(_num(m.get(k)) for m in per.values()) for k in ("views", "likes", "comments", "shares")}
        if per.get("youtube", {}).get("avg_view_pct"):
            total["avg_view_pct"] = per["youtube"]["avg_view_pct"]
        row = {**{k: p.get(k) for k in ("date", "title", "pillar", "topic", "hook_type", "hook_text", "sets", "characters", "duration", "beats", "series_episode")}, "platforms": per, "total": total}
        row["score"] = score(total)
        rows.append(row)

    prev_files = sorted((ANALYTICS / "history").glob("*.json"))
    prev = read_json(prev_files[-1]) if prev_files else None
    report = build_report(rows, channels, prev)

    snapshot = {"date": today(), "channels": channels, "posts": rows}
    write_json(ANALYTICS / "latest.json", snapshot)
    write_json(ANALYTICS / "history" / f"{today()}.json", {"date": today(), "channels": channels})
    (ANALYTICS / "report.md").write_text(report + "\n", encoding="utf-8")
    print(report)
    if "--no-telegram" not in sys.argv:
        tg_message(report)


if __name__ == "__main__":
    main()
