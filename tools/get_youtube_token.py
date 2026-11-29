"""Run this ONCE on your own computer to get YT_REFRESH_TOKEN.

1. pip install google-auth-oauthlib
2. Download your OAuth client JSON (Desktop app) from Google Cloud -> save as client_secret.json next to this file
3. python tools/get_youtube_token.py
A browser opens -> log in with the Google account that owns the YouTube channel -> allow.
Copy the 3 printed values into GitHub -> Settings -> Secrets and variables -> Actions.
"""
from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = [
    "https://www.googleapis.com/auth/youtube.upload",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/yt-analytics.readonly",
]
flow = InstalledAppFlow.from_client_secrets_file("client_secret.json", SCOPES)
creds = flow.run_local_server(port=0, prompt="consent", access_type="offline")
print("\nYT_CLIENT_ID     =", creds.client_id)
print("YT_CLIENT_SECRET =", creds.client_secret)
print("YT_REFRESH_TOKEN =", creds.refresh_token)
