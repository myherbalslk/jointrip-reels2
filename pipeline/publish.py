"""Upload today's reel to YouTube Shorts, Facebook Reels and TikTok.

Each platform is optional: if its secrets are missing it is skipped.
Results are saved to content/posts.json (used later by analytics.py).

Usage: python pipeline/publish.py content/<date>
"""
from __future__ import annotations

import json
import pathlib
import sys
import time

import requests

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from common import POSTS_FILE, env, log, read_json, write_json  # noqa: E402
from memory import add_episode  # noqa: E402

GRAPH = "https://graph.facebook.com/v23.0"


def caption_text(story: dict, limit: int = 2000) -> str:
    tags = " ".join(story.get("hashtags", []))
    return f"{story.get('description', '')}\n\n{tags}"[:limit]


# ------------------------------------------------------------------ YouTube
def youtube_creds():
    cid, secret, refresh = env("YT_CLIENT_ID"), env("YT_CLIENT_SECRET"), env("YT_REFRESH_TOKEN")
    if not (cid and secret and refresh):
        return None
    from google.oauth2.credentials import Credentials

    return Credentials(
        None,
        refresh_token=refresh,
        client_id=cid,
        client_secret=secret,
        token_uri="https://oauth2.googleapis.com/token",
    )


def publish_youtube(video: pathlib.Path, story: dict) -> dict | None:
    creds = youtube_creds()
    if not creds:
        log("[youtube] secrets missing, skipped")
        return None
    from googleapiclient.discovery import build
    from googleapiclient.http import MediaFileUpload

    yt = build("youtube", "v3", credentials=creds, cache_discovery=False)
    title = story.get("title_si") or story.get("title_en") or "JoinTrip"
    if "#shorts" not in title.lower() and len(title) < 90:
        title = f"{title} #shorts"
    body = {
        "snippet": {
            "title": title[:100],
            "description": caption_text(story, 4800) + "\n\n🚐 https://jointrip.lk",
            "tags": [h.lstrip("#") for h in story.get("hashtags", [])][:15],
            "categoryId": "19",  # Travel & Events
            "defaultLanguage": "si",
            "defaultAudioLanguage": "si",
        },
        "status": {
            "privacyStatus": env("YT_PRIVACY", "public"),
            "selfDeclaredMadeForKids": False,
        },
    }
    req = yt.videos().insert(part="snippet,status", body=body, media_body=MediaFileUpload(str(video), chunksize=-1, resumable=True))
    resp = None
    while resp is None:
        _, resp = req.next_chunk()
    vid = resp["id"]
    log(f"[youtube] uploaded https://youtube.com/shorts/{vid} status={resp.get('status', {}).get('privacyStatus')}")
    return {"id": vid, "url": f"https://youtube.com/shorts/{vid}"}


# ------------------------------------------------------------------ Facebook Reels
def publish_facebook(video: pathlib.Path, story: dict) -> dict | None:
    page, token = env("FB_PAGE_ID"), env("FB_PAGE_TOKEN")
    if not (page and token):
        log("[facebook] secrets missing, skipped")
        return None
    r = requests.post(f"{GRAPH}/{page}/video_reels", data={"upload_phase": "start", "access_token": token}, timeout=60)
    r.raise_for_status()
    video_id = r.json()["video_id"]
    size = video.stat().st_size
    with open(video, "rb") as f:
        up = requests.post(
            f"https://rupload.facebook.com/video-upload/v23.0/{video_id}",
            headers={"Authorization": f"OAuth {token}", "offset": "0", "file_size": str(size)},
            data=f,
            timeout=600,
        )
    up.raise_for_status()
    fin = requests.post(
        f"{GRAPH}/{page}/video_reels",
        data={
            "upload_phase": "finish",
            "video_id": video_id,
            "video_state": "PUBLISHED",
            "description": caption_text(story, 2000),
            "access_token": token,
        },
        timeout=60,
    )
    if not fin.ok:
        raise RuntimeError(f"facebook finish failed: {fin.text[:400]}")
    # wait for processing so we can report success honestly
    status = {}
    for _ in range(30):
        s = requests.get(f"{GRAPH}/{video_id}", params={"fields": "status,permalink_url", "access_token": token}, timeout=30)
        status = s.json()
        st = status.get("status", {}).get("video_status")
        if st in ("ready", "published") or status.get("status", {}).get("publishing_phase", {}).get("status") == "complete":
            break
        if st == "error":
            raise RuntimeError(f"facebook processing error: {json.dumps(status)[:400]}")
        time.sleep(10)
    url = status.get("permalink_url")
    if url and url.startswith("/"):
        url = "https://www.facebook.com" + url
    log(f"[facebook] reel {video_id} {url}")
    return {"id": video_id, "url": url or f"https://www.facebook.com/reel/{video_id}"}


# ------------------------------------------------------------------ TikTok
def tiktok_access_token() -> str | None:
    key, secret, refresh = env("TIKTOK_CLIENT_KEY"), env("TIKTOK_CLIENT_SECRET"), env("TIKTOK_REFRESH_TOKEN")
    if not (key and secret and refresh):
        return None
    r = requests.post(
        "https://open.tiktokapis.com/v2/oauth/token/",
        data={"client_key": key, "client_secret": secret, "grant_type": "refresh_token", "refresh_token": refresh},
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=30,
    )
    data = r.json()
    if "access_token" not in data:
        raise RuntimeError(f"tiktok token refresh failed: {data}")
    new_refresh = data.get("refresh_token")
    if new_refresh and new_refresh != refresh:
        # TikTok can rotate refresh tokens. Save it so the workflow updates the secret.
        pathlib.Path("tiktok_refresh_token.txt").write_text(new_refresh)
    return data["access_token"]


def publish_tiktok(video: pathlib.Path, story: dict) -> dict | None:
    token = tiktok_access_token()
    if not token:
        log("[tiktok] secrets missing, skipped (video is sent to Telegram for manual posting)")
        return None
    mode = env("TIKTOK_MODE", "inbox")  # inbox = draft in TikTok app; direct = post now (needs audited app for public)
    size = video.stat().st_size
    source = {"source": "FILE_UPLOAD", "video_size": size, "chunk_size": size, "total_chunk_count": 1}
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8"}
    if mode == "direct":
        body = {
            "post_info": {
                "title": caption_text(story, 2000),
                "privacy_level": env("TIKTOK_PRIVACY", "SELF_ONLY"),
                "disable_comment": False,
                "disable_duet": False,
                "disable_stitch": False,
            },
            "source_info": source,
        }
        url = "https://open.tiktokapis.com/v2/post/publish/video/init/"
    else:
        body = {"source_info": source}
        url = "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/"
    r = requests.post(url, headers=headers, json=body, timeout=60)
    data = r.json()
    if data.get("error", {}).get("code") not in (None, "ok"):
        raise RuntimeError(f"tiktok init failed: {data}")
    upload_url = data["data"]["upload_url"]
    publish_id = data["data"]["publish_id"]
    with open(video, "rb") as f:
        up = requests.put(
            upload_url,
            headers={"Content-Type": "video/mp4", "Content-Length": str(size), "Content-Range": f"bytes 0-{size - 1}/{size}"},
            data=f,
            timeout=600,
        )
    up.raise_for_status()
    log(f"[tiktok] uploaded publish_id={publish_id} mode={mode}")
    return {"publish_id": publish_id, "mode": mode}


# ------------------------------------------------------------------ main
def main(day: str) -> None:
    d = pathlib.Path(day)
    story = read_json(d / "story.json")
    video = d / "reel.mp4"
    if not video.exists():
        raise SystemExit(f"{video} not found")
    if env("DRY_RUN", "false").lower() == "true":
        log("[publish] DRY_RUN=true – not uploading")
        write_json(d / "publish.json", {"dry_run": True})
        add_episode(story, d.name)  # still remembered so the next story continues from it
        return

    results, errors = {}, {}
    wanted = env("PLATFORMS", "all").lower()
    for name, fn in (("youtube", publish_youtube), ("facebook", publish_facebook), ("tiktok", publish_tiktok)):
        if wanted != "all" and name not in wanted.split(","):
            continue
        try:
            res = fn(video, story)
            if res:
                results[name] = res
        except Exception as e:  # one platform failing must not block the others
            log(f"[{name}] FAILED: {e}")
            errors[name] = str(e)[:500]

    write_json(d / "publish.json", {"results": results, "errors": errors})
    posts = read_json(POSTS_FILE, [])
    posts.append(
        {
            "date": story.get("date") or d.name,
            "folder": d.name,
            "title": story.get("title_si"),
            "pillar": story.get("format") or story.get("pillar"),
            "hook_type": story.get("hook_type"),
            "hook_text": story.get("hook_text") or story["beats"][0]["lines"][0]["text"],
            "topic": story.get("topic"),
            "series_episode": story.get("series_episode"),
            "sets": sorted({b["location"] for b in story["beats"]}),
            "characters": sorted(story.get("cast", {}).keys()),
            "beats": len(story["beats"]),
            "duration": (read_json(d / "timeline.json", {}) or {}).get("duration"),
            "platforms": results,
        }
    )
    write_json(POSTS_FILE, posts)
    add_episode(story, d.name, results)
    if errors and not results:
        raise SystemExit("all uploads failed")


if __name__ == "__main__":
    main(sys.argv[1])
