#!/usr/bin/env bash
# Claude (Opus) writes or revises today's story, then the quality gate runs (arc / uniqueness / length).
# usage: tools/write_story.sh <date> <new|revise> [feedback text file]
set -euo pipefail
D="$1"; MODE="$2"; FB="${3:-}"
command -v claude >/dev/null || npm install -g @anthropic-ai/claude-code --silent
M="--model ${CLAUDE_MODEL:-claude-opus-5-5} --effort ${CLAUDE_EFFORT:-medium}"
TOOLS="Read,Write,Edit,Glob,Grep,WebSearch,WebFetch"
mkdir -p "content/$D"
python pipeline/make_prompt.py "$D" "$MODE" "$FB" > /tmp/prompt.md
claude -p "$(cat /tmp/prompt.md)" $M --allowedTools "$TOOLS" --permission-mode acceptEdits \
  --max-turns 60 > /tmp/claude.log 2>&1 || { cat /tmp/claude.log; exit 1; }
tail -15 /tmp/claude.log
test -s "content/$D/story.json"
for try in 1 2; do
  if python pipeline/story_check.py "content/$D/story.json" > /tmp/check.txt; then cat /tmp/check.txt; break; fi
  cat /tmp/check.txt
  claude -p "You wrote content/$D/story.json following prompts/daily_story.md, prompts/sinhala_style.md and prompts/learned_feedback.md. An automatic check found problems. $(cat /tmp/check.txt) Rewrite content/$D/story.json so it passes (same JSON format), keeping the owner's feedback applied." \
    $M --allowedTools "$TOOLS" --permission-mode acceptEdits --max-turns 30 > /tmp/claude2.log 2>&1 || cat /tmp/claude2.log
done
python pipeline/story_check.py "content/$D/story.json" || echo "::warning::story still has issues after rewrites"
python pipeline/validate_v2.py "content/$D/story.json"
