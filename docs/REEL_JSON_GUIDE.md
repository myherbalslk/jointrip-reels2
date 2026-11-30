# Reel script JSON – complete guide

**Fastest way:** send **/prompt** to the bot → it sends the latest master prompt (always with the current sounds and
characters). Paste it into ChatGPT or Claude as the first message
(or as a Project's instructions), give it your story idea, approve the script, and it outputs the reel JSON.
Copy that answer (or save it as reel.json) and send it to the Telegram bot.

You write one JSON file per reel and send it to the Telegram bot (as a **.json file**, or paste the text).
The bot checks it, then you press **🎬 Generate reel**.

- Full example: [`templates/reel_template.json`](../templates/reel_template.json)
- Smallest possible: [`templates/reel_minimal.json`](../templates/reel_minimal.json)
- In Telegram: send **/template** to get both files, **/characters** to see saved characters, **/help** for this guide.

> Tip: Telegram messages are limited to 4096 characters. For longer scripts send a **.json file**.
> Check your JSON at https://jsonlint.com before sending (missing commas are the most common mistake).

---

## 1. Top level

| Field | Required | What it does |
|---|---|---|
| `title_si` | ✅ | Video title (YouTube title / Facebook caption first line). Max ~90 characters. |
| `description` | – | Caption text under the video. Put a question to get comments. |
| `hashtags` | – | List, e.g. `["#SriLanka", "#සිංහල"]` |
| `captions` | – | `"word"` (default – one big word at a time) · `"line"` (whole sentence) · `"off"` |
| `music` | – | `"generated"` (default – new background music that follows the story mood) · `"none"` |
| `voice` | – | Narrator voice. Default `"Algenib"`. Others: Charon, Puck, Orus, Fenrir, Iapetus, Achird, Kore, Aoede… |
| `cast` | ✅ | The characters (section 2) |
| `beats` | ✅ | The scenes, in order (section 3). 3–16 scenes. |

## 2. `cast` – characters

Each character has an id (your choice, English letters, e.g. `"nuwan"`).

**Reuse a saved character:** just write `"kasun": {}` – the saved look is used automatically.
**New character:** give a full definition – it is **saved permanently** and can be reused later with `{}`.

```json
"nuwan": {
  "name": "Nuwan",
  "name_si": "නුවන්",
  "voice": "male",
  "personality": "over-confident bargain hunter",
  "look": { "shirt": "#27ae60", "pants": "#34495e", "hair": "short", "backpack": "#e67e22" }
}
```
- `personality` helps the narrator act the character's lines (one voice dubs everyone).
- `voice`: male · female · old_male · old_female · kid (only a hint for acting).

### `look` options (all characters have the white round head of the channel style)

| Field | Values |
|---|---|
| `shirt`, `pants` | colour as hex, e.g. `"#ff6b81"` (pick at https://htmlcolorcodes.com) |
| `bottom` | pants · shorts · sarong · skirt · dress |
| `hat` | none · cap · sunhat · police · helmet · headscarf · straw · beanie |
| `hatColor` | hex colour |
| `hair` | none · short · bun · long · curly · pony · bald |
| `hairColor` | hex colour (default black) |
| `facial` | none · mustache · beard · stubble |
| `glasses` / `sunglasses` | true / false |
| `pattern` | none · stripes · checks · dots · floral  (+ `pattern2` = second colour) |
| `tie`, `backpack` | hex colour (adds a tie / a backpack) |
| `height` | 0.8 (kid) … 1.15 (tall) |
| `build` | 0.85 (thin) … 1.25 (big) |

## 3. `beats` – scenes

Each beat = one camera shot with its own world, characters, voice lines and effects.

```json
{
  "arc": "conflict",
  "location": "country_road",
  "time": "rain",
  "text_overlay": "POV: trip එක දවසේම වැස්ස 😭",
  "lines": [
    { "speaker": "narrator", "text": "..." },
    { "speaker": "nuwan", "text": "...", "mood": "shouting angrily", "caption": "custom caption 😡" }
  ],
  "actors": [{ "id": "nuwan", "x": 0, "z": 0, "pose": "scared", "expr": "shock", "face": "camera", "to_x": 2 }],
  "props": [{ "model": "van", "x": 1.5, "motion": "crash" }],
  "camera": { "shot": "closeup", "target": "nuwan", "move": "dolly_zoom", "dutch": true },
  "fx": ["exclaim", "rain"],
  "fx_target": "nuwan",
  "sfx": ["boom"]
}
```

### Story & world
| Field | Values |
|---|---|
| `arc` | hook · rising · conflict · comeback · payoff — sets the **music mood** (optional; default: first = hook, last = payoff, others rising) |
| `location` | **country_road** (road, fields, palms) · **town_street** (buildings, shops, tuk-tuk) · **village** (houses, palms, dirt road) · **beach** (sea, palms, boat) · **tea_hills** (tea rows, hills) · **mountain_top** (rocks, sea of clouds) · **campfire** (forest, tents, fire) · **living_room** (sofa, table, window) · **sea** (ocean + sailing ship; characters in a rowboat) · **ship_deck** (on a sailing ship) |
| `time` | day · golden (sunset) · night · overcast · rain |
| `text_overlay` | big yellow text at the top during the scene (max ~40 characters) |

### Voice & captions
| Field | What it does |
|---|---|
| `lines` | 1–3 lines per scene, spoken in order |
| `speaker` | `"narrator"` or a cast id |
| `text` | **exactly what the voice says** – complete sentences only (never split a sentence over two lines – it breaks caption timing) |
| `mood` | how to say it: "shouting angrily", "whispering, scared", "proud and smug", "laughing" … (not spoken) |
| `caption` | optional: different text on screen for this line (e.g. add emojis). Otherwise the spoken words are shown. |

Scene length = the length of its lines. ~11 Sinhala characters ≈ 1 second. A good reel is 450–650 characters (45–60 s).

### Characters in the scene (`actors`, max 4)
| Field | Values |
|---|---|
| `id` | a cast id |
| `x` | left/right position −3 … 3 (0 = centre). Two people: −1 and 1 |
| `z` | depth −2 … 2 (negative = further away) |
| `pose` | stand · walk · run · point · wave · arms_up · celebrate · facepalm · shrug · think · hands_hips · sit · fall · phone · carry · scared · work |
| `expr` | neutral (deadpan) · happy · laugh · angry · furious · shock · sad · smug · worried · sleepy · cry · determined · confused |
| `face` | left · right · camera |
| `to_x` | walks (or runs, with pose run) to this x during the scene |
| `scale` | size, e.g. 0.8 for a kid |

### Vehicles & objects (`props`, max 3)
| Field | Values |
|---|---|
| `model` | car · car_sports · suv · taxi · police_car · van · truck · delivery · ambulance · firetruck · garbage_truck · tractor · cone · box · tire · bench · dumpster · trash · rock · ship · rowboat |
| `x`, `z` | position (vehicles automatically drive on the road) |
| `motion` | none · drive_left · drive_right · crash (drives in and hits, with shake) · fall (drops from the sky) · bounce · spin |
| `ry` | rotation in degrees |

### Camera
| Field | Values |
|---|---|
| `shot` | wide · two_shot · medium · closeup · extreme_closeup · low (heroic) · high · aerial · over_shoulder (needs 2 actors) · pov_drive (driver's view from a vehicle) |
| `target` | which character the camera looks at |
| `move` | push_in (default) · pull_out · pan_left · pan_right · orbit · crane_down · rise · whip · dolly_zoom ("oh no!") · follow · static |
| `dutch` | true = tilted camera (tension, chaos) |

### Effects
| Field | Values |
|---|---|
| `fx` (picture, max 3) | impact · flash · exclaim ❗ · question ❓ · anger 💢 · sweat 💦 · sparkle ✨ · hearts ❤️ · zzz 💤 · money 💸 · idea 💡 · speed_lines · rain · dust |
| `fx_target` | which character the emoji appears above |
| `sfx` (sound) | boom · scratch · slide_down · slide_up · drumroll · sparkle · boing · pop · ding · whoosh · impact · riser · tick |

**Meme sounds (myinstants library)** – use them like built-in sounds:
- in a scene, at its start: `"sfx": ["vine_boom"]`, or with a delay in seconds: `"sfx": [{"name": "bruh", "delay": 1.5}]`
- on a line, plays **right after that line** (best for punchlines): `{ "speaker": "narrator", "text": "...", "sfx": "emotional_damage" }`

Library: vine_boom · bruh · emotional_damage · oh_no · sad_violin · airhorn · anime_wow · wow · dun_dun · fbi_open_up · what_the_hell · nope · bonk · taco_bell · metal_pipe · huh · role_reveal · windows_error · sad_trombone · crickets · wrong_buzzer · correct · gasp · laugh_track · applause · few_moments_later · rizz · censor_beep · knock · notification · cash_register · suspense · slip · punch · camera_shutter

Telegram: **/sounds** (list) · **/soundtest** (listen to all) · **/lksounds** (find Sri Lankan / Sinhala sounds) ·
**/addsound name <myinstants link or search words> | <what it is>** (add your own – it is added to the master prompt
automatically; send /prompt again to copy the updated version).
Use song/music clips with care – Facebook may mute or flag copyrighted music.

Background music, scene-change whooshes and arc sounds are added automatically.

## 4. What happens after you send it
1. The bot replies within ~5 minutes: **✅ Script OK** (with a summary and any automatic fixes), or **❌ errors** with the exact field to fix.
2. Press **🎬 Generate reel** → ~25–35 minutes later the video arrives in Telegram.
3. Press **📘 Upload to Facebook**, **🌍 Upload everywhere** (Facebook + YouTube + TikTok, whichever are connected) or **🗑 Discard**.

You can send a corrected JSON any time – each script gets its own id (shown in the bot's reply).
