"""Turn a short-lived Facebook user token into a NEVER-EXPIRING Page token.

1. developers.facebook.com -> create app (type Business) -> you are admin, no review needed for your own page
2. Graph API Explorer -> select your app -> add permissions:
   pages_show_list, pages_read_engagement, pages_manage_posts, read_insights, publish_video, business_management
   -> Generate Access Token (log in, pick the JoinTrip page)
3. python tools/get_facebook_token.py <APP_ID> <APP_SECRET> <SHORT_USER_TOKEN>
"""
import sys, requests

app_id, app_secret, short = sys.argv[1:4]
G = "https://graph.facebook.com/v23.0"
long_user = requests.get(f"{G}/oauth/access_token", params={
    "grant_type": "fb_exchange_token", "client_id": app_id, "client_secret": app_secret, "fb_exchange_token": short,
}).json()["access_token"]
pages = requests.get(f"{G}/me/accounts", params={"access_token": long_user}).json()["data"]
for p in pages:
    print(f"\nPage: {p['name']}\nFB_PAGE_ID    = {p['id']}\nFB_PAGE_TOKEN = {p['access_token']}")
print("\n(Page tokens made from a long-lived user token do not expire.)")
