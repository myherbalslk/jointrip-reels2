"""Make text easier for Sinhala TTS: write common English loanwords in Sinhala script and numbers as words.
TTS engines often switch to an English/Indian accent on Latin words in the middle of Sinhala."""
from __future__ import annotations

import re

LOANWORDS = {
    "gps": "ජීපීඑස්", "van": "වෑන්", "bus": "බස්", "trip": "ට්‍රිප්", "phone": "ෆෝන්", "signal": "සිග්නල්",
    "photo": "ෆොටෝ", "photos": "ෆොටෝස්", "selfie": "සෙල්ෆි", "map": "මැප්", "shortcut": "ෂෝට්කට්", "driver": "ඩ්‍රයිවර්",
    "tractor": "ට්‍රැක්ටර්", "view": "වීව්", "tourist": "ටුවරිස්ට්", "tourists": "ටුවරිස්ට්ලා", "ok": "ඕකේ", "okay": "ඕකේ",
    "sorry": "සොරි", "plan": "ප්ලෑන්", "budget": "බජට්", "seat": "සීට්", "hotel": "හෝටල්", "room": "රූම්", "train": "ට්‍රේන්",
    "ticket": "ටිකට්", "camera": "කැමරා", "video": "වීඩියෝ", "online": "ඔන්ලයින්", "wifi": "වයිෆයි", "battery": "බැටරි",
    "alarm": "ඇලාම්", "promise": "ප්‍රොමිස්", "boss": "බොස්", "office": "ඔෆිස්", "car": "කාර්", "jeep": "ජීප්", "taxi": "ටැක්සි",
    "police": "පොලිස්", "doctor": "ඩොක්ටර්", "game": "ගේම්", "party": "පාටි", "chance": "චාන්ස්", "super": "සුපර්",
    "best": "බෙස්ට්", "class": "ක්ලාස්", "school": "ස්කෝල්", "app": "ඇප්", "like": "ලයික්", "comment": "කමෙන්ට්",
    "share": "ෂෙයා", "follow": "ෆලෝ", "part": "පාට්", "episode": "එපිසෝඩ්", "rs": "රුපියල්", "km": "කිලෝමීටර්",
}

ONES = ["", "එක", "දෙක", "තුන", "හතර", "පහ", "හය", "හත", "අට", "නවය"]


def num_si(n: int) -> str:
    """Simple Sinhala number words (0-9999)."""
    words = {0: "බිංදුව", 10: "දහය", 11: "එකොළහ", 12: "දොළහ", 13: "දහතුන", 14: "දාහතර", 15: "පහළොව", 16: "දාසය",
             17: "දාහත", 18: "දහඅට", 19: "දහනවය", 20: "විස්ස", 30: "තිහ", 40: "හතළිහ", 50: "පනහ", 60: "හැට", 70: "හැත්තෑව",
             80: "අසූව", 90: "අනූව", 100: "සියය", 1000: "දාහ"}
    if n in words:
        return words[n]
    if n < 10:
        return ONES[n]
    tens_pref = {2: "විසි", 3: "තිස්", 4: "හතළිස්", 5: "පනස්", 6: "හැට", 7: "හැත්තෑ", 8: "අසූ", 9: "අනූ"}
    if n < 100:
        t, o = divmod(n, 10)
        return tens_pref[t] + ONES[o]
    pre = {1: "එක්", 2: "දෙ", 3: "තුන්", 4: "හාර", 5: "පන්", 6: "හය", 7: "හත්", 8: "අට", 9: "නව", 10: "දස"}
    if n < 1000:
        h, r = divmod(n, 100)
        hp = "එකසිය" if h == 1 else pre[h] + "සිය"
        return hp + (" " + num_si(r) if r else "ය")
    th, r = divmod(n, 1000)
    if th in pre:
        tp = "දාහ" if (th == 1 and not r) else pre[th] + ("දහස්" if r else "දහස")
    else:
        tp = num_si(th) + (" දහස්" if r else " දහස")
    return tp + (" " + num_si(r) if r else "")


def to_sinhala_script(text: str) -> str:
    def repl(m: re.Match) -> str:
        w = m.group(0)
        return LOANWORDS.get(w.lower(), w)

    text = re.sub(r"[A-Za-z]+", repl, text)
    text = re.sub(r"\d+", lambda m: num_si(int(m.group(0))) if int(m.group(0)) < 10000 else m.group(0), text)
    return text


if __name__ == "__main__":
    print(to_sinhala_script("GPS එක දාමුද? van එකේ 4 දෙනයි, Rs 6500 යි. Phone signal නෑ"))
