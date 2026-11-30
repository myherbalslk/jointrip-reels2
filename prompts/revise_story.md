# Task: revise today's script using the channel owner's feedback – and LEARN from it

Script: **`{{OUT}}`** (date {{DATE}}). The owner read it in Telegram and replied:

> {{FEEDBACK}}

## Step 1 — learn (most important)
Open `prompts/learned_feedback.md`. Turn this feedback into **general, reusable rules** that will make EVERY future script
better (e.g. "Owner wants hooks that start with a question to the viewer", "Never use the word X", "Prefer village settings",
"Character lines must be max 5 words"). Merge with existing rules, remove duplicates, resolve contradictions in favour of the
newest feedback, keep the most important first, max 60 lines. Story-specific fixes ("change line 3") do NOT go there,
but the taste behind them does ("owner dislikes jokes about money" etc.). Keep the file's header.

## Step 2 — rewrite the script
Rewrite `{{OUT}}` applying the feedback fully. Unless the owner asked for a totally new story, keep what they did not complain
about. Follow all rules in `prompts/daily_story.md`, `prompts/sinhala_style.md` and `prompts/learned_feedback.md`
(same JSON format, arc A or B, natural correct Sinhala, unique vs `content/episodes.json`).
Then do the native Sinhala editor pass and the critic pass again on the whole script.

Do not edit other files. Do not run commands.
