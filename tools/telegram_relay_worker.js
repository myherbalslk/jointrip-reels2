// Cloudflare Worker: Telegram webhook -> GitHub (instant bot replies). Free plan is enough.
// Settings → Variables and Secrets (all as "Secret"):
//   TG_SECRET  – any random password you choose (also used in setWebhook)
//   GH_TOKEN   – GitHub fine-grained token, repository = your reel repo, permission "Contents: Read and write"
//   REPO       – e.g. myherbalslk/jointrip-reels2
//   TG_TOKEN   – your Telegram bot token (only used to stop the button "loading" spinner immediately)
export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("relay ok");
    if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TG_SECRET) {
      return new Response("forbidden", { status: 403 });
    }
    const update = await request.json();
    // stop the spinner on inline buttons right away
    if (update.callback_query && env.TG_TOKEN) {
      await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/answerCallbackQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callback_query_id: update.callback_query.id, text: "⏳ Working on it…" }),
      });
    }
    const r = await fetch(`https://api.github.com/repos/${env.REPO}/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GH_TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "telegram-relay",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ event_type: "telegram", client_payload: { update } }),
    });
    if (!r.ok) console.log("GitHub dispatch failed", r.status, await r.text());
    return new Response("ok"); // always 200 so Telegram doesn't retry forever
  },
};
