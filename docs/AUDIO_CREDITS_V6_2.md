# Oasis 3D v6.2 — Audio Credits & Provenance (Tactile Party Audio)

- **วันที่ดำเนินการ:** 2026-12-17
- **ขอบเขต:** แทนที่ไฟล์เสียงสังเคราะห์เดิมทั้ง 20 ไฟล์ใน `public/audio/` ด้วยเสียงจากแหล่ง **CC0 1.0 Universal (Public Domain Dedication)** ล้วน
- **ผู้สร้างไฟล์:** `scripts/build_oasis_audio_v6_2.py` (รันซ้ำได้: `python scripts/build_oasis_audio_v6_2.py`)
- **สรุปขนาดรวม:** `public/audio/` = **1,227,973 bytes (1,199.2 KB / 1.17 MB)** จาก 20 ไฟล์ MP3 (ไม่รวม `desktop.ini` ของ Windows) อยู่ใต้เพดาน ~1.5 MB
- **หมายเหตุทางกฎหมาย:** CC0 ไม่บังคับให้แสดงเครดิต แต่เอกสารนี้บันทึกผู้สร้าง แหล่งที่มา ลิงก์ และการแก้ไขทุกไฟล์เพื่อการตรวจสอบย้อนหลัง

> **แหล่งดาวน์โหลด:** ดาวน์โหลดเมื่อ 2026-12-17
> - Freesound: ใช้ไฟล์ `-hq.mp3` จากพรีวิวสาธารณะของเสียงที่เป็น CC0 (หน้าเสียงระบุผู้เผยแพร่และลิงก์ CC0 ตรงกันทุกไฟล์) แล้วนำมาตัด/ผสม/เข้ารหัสใหม่
> - Kenney.nl: ดาวน์โหลดแพ็ก audio ฟรีจากหน้าเว็บอย่างเป็นทางการของ Kenney (CC0) โดยตรง (มีสำเนาบน OpenGameArt ด้วย)

---

## 1. SFX 18 ไฟล์ (Mono, 44.1 kHz, 96–128 kbps เป้าหมาย, 8–25 KB/ไฟล์)

| ไฟล์ปลายทาง | ขนาด | ผู้สร้าง / แหล่งต้นฉบับ (CC0) | ลิงก์ | การตัดต่อ |
|---|---:|---|---|---|
| `sfx-pyramid-shake.mp3` | 19,486 B | **Kenney** — `dice-shake-1.ogg` จากแพ็ก *Casino Audio* | https://kenney.nl/assets/casino-audio | ตัด 0.00–1.32s, fade in/out, normalize -1.5 dBFS, 112 kbps |
| `sfx-die-rattle.mp3` | 16,557 B | **Kenney** — `dice-shake-2.ogg` จากแพ็ก *Casino Audio* | https://kenney.nl/assets/casino-audio | ตัด 0.00–1.12s, fade, normalize, 112 kbps |
| `sfx-die-land.mp3` | 8,882 B | **ekfink** — *dice roll_wooden table_2.wav* (Freesound #235489) | https://freesound.org/people/ekfink/sounds/235489/ | ใช้เฉพาะจังหวะกระทบที่ 1.97–2.52s, fade, normalize, 112 kbps |
| `sfx-die-pop.mp3` | 8,513 B | **thomasjaunism** — *Wood block hit* (Freesound #218460) | https://freesound.org/people/thomasjaunism/sounds/218460/ | ตัด 0.03–0.31s + trailing silence ถึง 0.54s, normalize, 112 kbps |
| `sfx-die-bounce.mp3` | 13,638 B | **ekfink** — *dice roll_wooden table_2.wav* (Freesound #235489) | https://freesound.org/people/ekfink/sounds/235489/ | ช่วงกระดอน 0.80–1.70s (หลายจังหวะ), fade, normalize, 112 kbps |
| `sfx-camel-step.mp3` | 8,883 B | **craigsmith** — *R13-19-Muffled Hooves.wav* (Freesound #479691) | https://freesound.org/people/craigsmith/sounds/479691/ | ก้าวแรก 0.10–0.52s + trailing silence ถึง 0.56s, normalize, 112 kbps |
| `sfx-stack-land.mp3` | 9,632 B | **McDrok_the_RhythmDoc** — *Darbuka Drum Percussion* (Freesound #538253) + **thomasjaunism** — *Wood block hit* | https://freesound.org/people/McDrok_the_RhythmDoc/sounds/538253/ · https://freesound.org/people/thomasjaunism/sounds/218460/ | ผสมจังหวะ dum ต่ำ 2.10–2.62s กับไม้เคาะ, normalize, 112 kbps |
| `sfx-tile-place.mp3` | 8,512 B | **Kenney** — `chip-lay-2.ogg` จากแพ็ก *Casino Audio* | https://kenney.nl/assets/casino-audio | ตัด 0.00–0.27s + trailing silence ถึง 0.54s, normalize, 112 kbps |
| `sfx-tile-cheer.mp3` | 22,357 B | **FoolBoyMedia** — *Crowd Cheer II* (Freesound #397435) | https://freesound.org/people/FoolBoyMedia/sounds/397435/ | ช่วงเชียร์ 1.68–3.48s, fade in 18ms / out 240ms, normalize, 96 kbps |
| `sfx-tile-boo.mp3` | 22,355 B | **mrrap4food** — *Crowd Booing 3.mp3* (Freesound #619047) + **dr_skitz** — *boo.wav* (Freesound #353925) | https://freesound.org/people/mrrap4food/sounds/619047/ · https://freesound.org/people/dr_skitz/sounds/353925/ | ผสมเสียงโห่ crowds 0.46–2.26s กับเสียง “บู” ใกล้ ๆ 0.05–1.25s (ออฟเซต 0.28s), รวม 1.80s, normalize, 96 kbps |
| `sfx-coin.mp3` | 8,515 B | **Vrymaa** — *Gold coins - Weighting the loot, balance* (Freesound #770106) | https://freesound.org/people/Vrymaa/sounds/770106/ | หั่นจังหวะเหรียญกระทบ 4.70–5.24s, fade, normalize, 112 kbps |
| `sfx-card-slide.mp3` | 9,242 B | **Kenney** — `card-slide-5.ogg` จากแพ็ก *Casino Audio* | https://kenney.nl/assets/casino-audio | ตัด 0.00–0.60s, fade, normalize, 112 kbps |
| `sfx-leg-bet.mp3` | 8,881 B | **Kenney** — `card-place-2.ogg` จากแพ็ก *Casino Audio* | https://kenney.nl/assets/casino-audio | ตัด 0.00–0.50s + trailing silence ถึง 0.56s, normalize, 112 kbps |
| `sfx-leg-end.mp3` | 20,796 B | **plasterbrain** — *Tada Fanfare F* (Freesound #397354) | https://freesound.org/people/plasterbrain/sounds/397354/ | ตัด 0.00–1.66s, fade out 220ms, normalize, 96 kbps |
| `sfx-victory.mp3` | 24,250 B | **FunWithSound** — *Success Fanfare Trumpets.mp3* (Freesound #456966) + **FoolBoyMedia** — *Crowd Cheer II* | https://freesound.org/people/FunWithSound/sounds/456966/ · https://freesound.org/people/FoolBoyMedia/sounds/397435/ | แฟนแฟร์ทรัมเป็ต 0.00–1.95s ผสมเสียงเชียร์เริ่มที่ 0.30s, fade out 220ms, 1.95s, 96 kbps |
| `sfx-crazy-twist.mp3` | 23,321 B | **craigsmith** — *G12-05-Camel Grunt.wav* (Freesound #437937) + **magnuswaker** — *Boing 2* (Freesound #540790) + **martian** — *classic dizzy take slide whistle.wav* (Freesound #403002) | https://freesound.org/people/craigsmith/sounds/437937/ · https://freesound.org/people/magnuswaker/sounds/540790/ · https://freesound.org/people/martian/sounds/403002/ | เสียงอูฐคำราม 1.30–1.96s + บูมิงเริ่ม 0.58s + สไลด์หวีดเริ่ม 0.54s, รวม 1.88s, normalize, 96 kbps |
| `sfx-ui-click.mp3` | 8,508 B | **Kenney** — `click_001.ogg` จากแพ็ก *Interface Sounds* | https://kenney.nl/assets/interface-sounds | ตัด 0.00–0.16s + trailing silence ถึง 0.53s, normalize -2 dBFS, 112 kbps |
| `sfx-ui-tab.mp3` | 8,506 B | **Kenney** — `switch_004.ogg` จากแพ็ก *Interface Sounds* | https://kenney.nl/assets/interface-sounds | ตัด 0.00–0.34s + trailing silence ถึง 0.54s, normalize -2 dBFS, 112 kbps |

**หมายเหตุ:** ไฟล์หนึ่งช็อตสั้นมาก (die-pop, die-land, camel-step, tile-place, leg-bet, ui-click, ui-tab) ถูกเติมช่วงเงียบต่อท้ายเล็กน้อยเพื่อให้ไฟล์มีขนาดไม่ต่ำกว่า 8 KB ที่บิตเรต 112 kbps ตามงบที่กำหนด โดยไม่มีการสังเคราะห์เสียงใด ๆ ในไฟล์เหล่านี้

---

## 2. BGM — `bgm-oasis.mp3` 16 บาร์ 130 BPM 29.538 วินาที

- **ขนาด:** 592,074 bytes · Stereo 44.1 kHz · 160 kbps
- **แนวคิด:** เรียบเรียงใหม่เป็นลูปปาร์ตี้ทะเลทราย 16 บาร์ที่ **130 BPM** (beat = 60/130, 64 beats = 29.53846s = 1,302,646 samples) จากเสียงบันทึกจริง CC0 หลายชั้น แล้วพับหาง (equal-power fold) กลับต้นลูปเพื่อไม่ให้สะดุด

| ชั้นเสียง | ต้นฉบับ (CC0) | ผู้สร้าง | ลิงก์ | การประมวลผล |
|---|---|---|---|---|
| กลอง besar / จังหวะหลัก | *davul.wav* — Turkish drum loop 120 BPM | **kroshe** (Freesound #468506) | https://freesound.org/people/kroshe/sounds/468506/ | pitch +2 semitones (E→F#), time-stretch 120→130 BPM เป็นลูป 4 บาร์, พับหาง 0.10s, วน 4 รอบ |
| จังหวะ 2/4 + แทมบูรีน | *Arabic 2-4.wav* — Arabic loop in 2/4 rhythm | **nemaavla** (Freesound #510745) | https://freesound.org/people/nemaavla/sounds/510745/ | time-stretch 127→130 BPM เป็นลูป 8 บาร์ (14.769s), พับหาง 0.12s, วน 2 รอบ |
| ทำนองฟลู้ต (บาร์ 1–8) | *Arabic Flute 04 130BPM* | **DYEKHO** (Freesound #713120) | https://freesound.org/people/DYEKHO/sounds/713120/ | pitch +4 semitones (D→F# ให้ตรงกับ saz/percussion), พับหาง 0.22s, fade out ท้ายช่วง 0.45s |
| ทำนองซาซ (บาร์ 9–16) | *SAZ instrument ORIGINAL(Chen)record@130bpm* | **Hybridkin** (Freesound #749332) | https://freesound.org/people/Hybridkin/sounds/749332/ | ตัด 8 บาร์จากช่วงท้ายที่มีพลัง เริ่มที่ downbeat บาร์ 31 (55.48s), พับหาง 0.35s, pre-emphasis อ่อน ๆ |
| เสียงปรบมือ (บีต 2 และ 4) | *Burst of a short clap.mp3* | **mrrap4food** (Freesound #619035) | https://freesound.org/people/mrrap4food/sounds/619035/ | ตัด 3 ตัวอย่างปรบมือจริง (0.06s, 1.22s, 1.87s) วางแบบ wrap-around ทุกบาร์ บีต 2/4 ค่อย ๆ เพิ่มระดับในช่วง 4 บาร์แรก |

- การมิกซ์: ปรับ RMS แต่ละชั้น (davul -19.5 dB, 2/4 -19.0 dB, flute -17.6 dB, saz -17.2 dB, claps -27.5 dB), รวมเป็น mono, soft-saturation (tanh) + normalize -1.2 dBFS, ขยาย stereo ด้วยการถ่วงน้ำหนัก flute/saz เล็กน้อย
- ไม่มีเสียงสังเคราะห์หรือเครื่องดนตรี MIDI ที่สร้างจากโค้ดใน BGM — ทุกชั้นมาจากไฟล์บันทึก CC0 ข้างต้น

---

## 3. Ambience — `amb-oasis.mp3`

- **ขนาด:** 385,065 bytes · Stereo 44.1 kHz · 128 kbps · 24.000 วินาที
- **ต้นฉบับ:** **dhallcomposer** — *Looping Gentle Wind Ambience on an Open Desert Plain.wav* (Freesound #697217) — CC0
  https://freesound.org/people/dhallcomposer/sounds/697217/
- **การประมวลผล:** ตัด 24.0s + หาง 1.5s, equal-power fold หัวลูป, normalize -3 dBFS, stereo dual-mono (ไม่ใส่ Haas delay เพราะทำให้เสียงกลายเป็น whoosh), fade ขอบ 40ms
- (ไม่ได้ใช้ไฟล์น้ำพุ/น้ำในเวอร์ชันส่งมอบ เนื่องจากการทดสอบการได้ยินพบว่าเสียงน้ำกลบเอกลักษณ์ของลมทะเลทราย)

---

## 4. แพ็ก Kenney.nl (CC0 1.0) ที่ใช้

| แพ็ก | ลิงก์ | ไฟล์ที่ใช้ |
|---|---|---|
| Casino Audio | https://kenney.nl/assets/casino-audio | dice-shake-1.ogg, dice-shake-2.ogg, chip-lay-2.ogg, card-slide-5.ogg, card-place-2.ogg |
| Interface Sounds | https://kenney.nl/assets/interface-sounds | click_001.ogg, switch_004.ogg |

---

## 5. ผลตรวจหลังสร้าง (จริง)

- `ffprobe`: 20 ไฟล์ MP3 ครบถ้วน — SFX เป็น mono 44.1 kHz ความยาว 0.53–1.95s, บิตเรตเฉลี่ย 99–129 kbps; BGM 29.54s stereo 160 kbps; ambience 24.00s stereo 128 kbps
- `earshot describe` (ตรวจการได้ยินด้วยโมเดลในเครื่อง):
  - `sfx-tile-cheer`: strong — applause / a crowd cheering / a hand clap
  - `sfx-tile-boo`: crowd cheering (plausible) + sustained tone จากเสียง “บู” ของฝูงชน (ต้นฉบับคือ *Crowd Booing 3* และ *boo.wav* โดยตรง)
  - `sfx-coin`: strong — coins dropping
  - `sfx-die-pop`: strong — a wooden block hit / wooden knock
  - `sfx-pyramid-shake`: strong — dominoes falling / dice in cup
  - `sfx-camel-step`: strong — footsteps (muffled hooves)
  - `bgm-oasis.mp3`: Music / Mandolin / Folk music / Flamenco / Percussion; realness = **real or pro-produced (p_real 0.955)**; seam jump 0.0098 (ต่ำกว่า median diff 0.0457)
  - `amb-oasis.mp3`: strong — “a gust of wind rushing past” (z +3.22); seam jump 0.0001
- `earshot realness` ของแหล่งต้นฉบับหลัก: saz 0.955, arabic_flute 0.916, arabic_2_4 0.984, davul 0.504 (uncertain — ใช้เป็นกลองชั้นรอง), coins 0.939, cheer 0.936, boo 0.963/0.986, camel_grunt 0.902, woodblock 0.901, dice-shake 0.90, dice_wood 0.888, hoof_muffled 0.876, clap 0.929, desert_wind 0.932, boing 0.994, fanfare_trumpets 0.841, tada_f 0.889, slide_whistle 0.39 (uncertain — ใช้เป็นเสียงประกอบตลกสั้น ๆ ใน sfx-crazy-twist)
- ขนาดรวม `public/audio/` = **1,227,973 bytes** (เป้า ≤ ~1.5 MB)

## 6. ไฟล์ที่เกี่ยวข้อง

- `scripts/build_oasis_audio_v6_2.py` — สคริปต์สร้างเสียงทั้ง 20 ไฟล์จากแหล่ง CC0 (ดาวน์โหลด source ที่ขาดอัตโนมัติ)
- `scripts/audio_v6_2_build_report.json` — บันทึกขนาดไฟล์ผลลัพธ์
- `scripts/generate_oasis_audio.py` — สคริปต์สังเคราะห์รุ่น v6/v6.1 (เก็บไว้เป็นประวัติ ไม่ได้ใช้กับ v6.2 แล้ว)
