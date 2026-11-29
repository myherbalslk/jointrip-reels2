"""Run this ONCE on your own computer to get TIKTOK_REFRESH_TOKEN.

Needs: a TikTok developer app (developers.tiktok.com) with Login Kit + Content Posting API,
scopes: user.info.basic, user.info.stats, video.upload, video.publish, video.list
Redirect URI registered in the app: https://jointrip.lk/  (any https URL you own works)

python tools/get_tiktok_token.py <CLIENT_KEY> <CLIENT_SECRET> <REDIRECT_URI>
"""
import secrets, sys, urllib.parse, requests

key, secret, redirect = sys.argv[1], sys.argv[2], sys.argv[3]
state = secrets.token_urlsafe(8)
url = "https://www.tiktok.com/v2/auth/authorize/?" + urllib.parse.urlencode({
    "client_key": key, "response_type": "code", "redirect_uri": redirect, "state": state,
    "scope": "user.info.basic,user.info.stats,video.upload,video.publish,video.list",
})
print("1) Open this link, log in with your TikTok account and allow:\n\n" + url)
back = input("\n2) After allowing, you are sent to your redirect page. Paste that FULL address here:\n> ").strip()
code = urllib.parse.parse_qs(urllib.parse.urlparse(back).query)["code"][0]
r = requests.post("https://open.tiktokapis.com/v2/oauth/token/", data={
    "client_key": key, "client_secret": secret, "code": code,
    "grant_type": "authorization_code", "redirect_uri": redirect,
}, headers={"Content-Type": "application/x-www-form-urlencoded"}).json()
print("\nTIKTOK_REFRESH_TOKEN =", r.get("refresh_token") or r)
