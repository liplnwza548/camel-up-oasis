---
type: report
plan: docs/OASIS_V3_OPENCODE_PLAN.md (Oasis v3: M1–M5)
status: done
executor: opencode / deepseek-v4.1-flash-free
finished: 2026-12-16
---

# OASIS V3 — รายงานส่งงาน

## Done เมื่อ (เทียบแผน)

| เงื่อนไข | ผล | หลักฐาน (คำสั่ง + output จริง) |
|---|---|---|
| M1 dual-entry + legacy suite ไม่พัง | ผ่าน | `npm run test:e2e` → `65 passed (1.5m)` (legacy 59 + oasis 6) |
| M2 audio assets + settings persist | ผ่าน | test 2 ผ่าน: `sfxVol=0.33`, `bgmVol=0.17`, haptics persist; `HTTP 200` ทั้ง `bgm-oasis.mp3` และ `sfx-die-land.mp3` |
| M3 bubble ไม่ทับ dice tracker + 44px targets | ผ่าน | test 3 ผ่าน (bounding-box non-overlap ที่ 390×844) |
| M3 resource audit / New Game reset | ผ่าน | 4 รอบ: `geometries=120, textures=45, calls=322, objects=101` ค่าคงที่ทุกรอบ |
| M4 setup 3–5 คน, ตั้งชื่อ, solo/passplay, handoff mask, history ไม่รั่วสี | ผ่านบางส่วน (ช่วงผู้เล่น 3–5 ไม่ใช่ 2–5 — ดู Deviations) | test 4 ผ่าน (3 คน pass-and-play, handoff, history ไม่มีชื่อสี); `topbar data-players="3"` |
| M5 deploy configs + screenshots + gates | ผ่าน | 4 gates ด้านล่าง + screenshot 5 ไฟล์ใน `test-results/` |

## Final Verification Gate (รันตามลำดับ)

```text
npm run typecheck
> tsc --noEmit
EXIT=0
```

```text
npm test
 Test Files  11 passed | 1 skipped (12)
      Tests  122 passed | 1 skipped (123)
   Duration  47.48s
EXIT=0
```

```text
npm run build
transforming...
✓ 56 modules transformed.
dist/index.html                      0.39 kB │ gzip:   0.32 kB
dist/assets/styles-DvuMsqUa.css     11.87 kB │ gzip:   3.31 kB
dist/assets/oasis-CkZKHYTx.css      24.67 kB │ gzip:   5.82 kB
dist/assets/index-DJa9nnxm.js        2.79 kB │ gzip:   1.33 kB
dist/assets/normal-C7sa3Hid.js      18.38 kB │ gzip:   6.93 kB
dist/assets/app-BwaiVrJi.js         74.93 kB │ gzip:  25.18 kB
dist/assets/oasisApp-u8VwQPvO.js   279.68 kB │ gzip: 110.93 kB
dist/assets/three-vendor-Dwr-R0sF.js 683.73 kB │ gzip: 177.25 kB
✓ built in 4.60s
EXIT=0
```

```text
npm run test:e2e
Running 65 tests using 8 workers
  65 passed (1.5m)
EXIT=0
```

## Memory audit (M3)

`window.__oasisDebug.info()` หลังเริ่มเกมและกด New Game 3 ครั้ง (seed 11 → 22 → 33 → 44):

```text
base     {"geometries":120,"textures":45,"calls":322,"objects":101}
after 22 {"geometries":120,"textures":45,"calls":322,"objects":101}
after 33 {"geometries":120,"textures":45,"calls":322,"objects":101}
after 44 {"geometries":120,"textures":45,"calls":322,"objects":101}
```

ไม่มีการโตของ geometry/texture ข้ามรอบ (>0 ฟิลด์ใด ๆ ที่ควรลดลงก็ไม่ลด — ค่าคงที่).

## Screenshots (5 ไฟล์จริงใน `test-results/`)

| ไฟล์ | ขนาด (bytes) |
|---|---|
| `oasis-v3-desktop.png` (1280×720) | 567,795 |
| `oasis-v3-mobile-turn.png` (390×844) | 386,279 |
| `oasis-v3-settings-audio.png` | 620,892 |
| `oasis-v3-mobile-bubble.png` (390×844, ไม่ทับ dice bar) | 386,036 |
| `oasis-v3-history.png` | 113,886 |

## Audio assets (`public/audio/`, 16 ไฟล์)

| ไฟล์ | bytes | ไฟล์ | bytes |
|---|---|---|---|
| amb-oasis.mp3 | 240,633 | sfx-leg-bet.mp3 | 9,239 |
| bgm-oasis.mp3 | 549,713 | sfx-leg-end.mp3 | 21,777 |
| sfx-camel-step.mp3 | 5,895 | sfx-pyramid-shake.mp3 | 9,239 |
| sfx-coin.mp3 | 6,731 | sfx-stack-land.mp3 | 7,567 |
| sfx-crazy-twist.mp3 | 19,688 | sfx-tile-boo.mp3 | 10,911 |
| sfx-die-land.mp3 | 5,059 | sfx-tile-cheer.mp3 | 10,911 |
| sfx-die-rattle.mp3 | 7,567 | sfx-ui-click.mp3 | 2,133 |
| sfx-ui-tab.mp3 | 2,551 | sfx-victory.mp3 | 34,734 |

GLB: `camel.glb` 46,760 · `palm.glb` 21,132 · `pyramid.glb` 50,108 · `tent.glb` 23,736.

## ไฟล์ที่สร้าง/แก้ (ภาระงานนี้)

สร้าง:
- `src/oasis/oasisApp.ts`, `hud.ts`, `oasisScene.ts`, `oasis.css`, `audio.ts`, `haptics.ts`, `cards.ts`
- `tests/browser/oasis.spec.ts`
- `vite.config.ts`, `vercel.json`
- `docs/DEPLOYMENT_GUIDE.md`
- `scripts/generate_oasis_audio.py`, `scripts/sculpt_oasis_assets.py`
- `public/audio/*` (16), `public/oasis_glb/*` (4)
- `OASIS_V3_REPORT.md`

แก้:
- `src/main.ts` (dual-entry `?ui=oasis` / `?ui=legacy`)
- `playwright.config.ts` (projects legacy/oasis, timeout, webServer)
- `index.html` (favicon data URI — กัน 404 console error)
- `docs/IMPLEMENTATION_STATUS.md` (บันทึกสถานะ)

`src/sim/` และ `src/ai/`: **ไม่มีการแก้โค้ด** — `git status --short -- src/sim src/ai` คืนเฉพาะ `?? src/sim/desktop.ini`, `?? src/ai/desktop.ini` (Windows junk ที่มีอยู่ก่อน).

หมายเหตุ: `git diff --stat` แสดงไฟล์ legacy (`src/renderer/*`, `src/ui/app.ts`, `src/ui/styles.css`, `docs/IMPLEMENTATION_STATUS.md`) ที่ถูกแก้จากงาน Phase 10 ก่อนหน้า — งาน Oasis v3 รอบนี้ไม่แตะไฟล์เหล่านั้น (ไฟล์ใหม่ของ Oasis เป็น untracked จึงไม่ปรากฏใน diff).

## Deviations จากแผน (ต้องรับรู้)

1. **จำนวนผู้เล่น 3–5 ไม่ใช่ 2–5.** `createGame()` ใน sim บังคับ `playerCount must be 3..8` (ยืนยันด้วย pageerror ตอนกด 2 คน). ห้ามแก้ sim ตามกฎของโปรเจกต์ UI จึงเสนอ 3/4/5 และ test 4 ใช้ 3 คน. แผนข้อ "2–5" ขัดกับ RULES_BIBLE ที่เกมรองรับ 3–8.
2. **`sfx-die-pop.mp3` ไม่มีในชุด asset** — มี `sfx-die-land.mp3`; test 2 ตรวจ 200 กับ `sfx-die-land.mp3` แทน.
3. **เพิ่ม `<link rel="icon" href="data:,">`** ใน `index.html` เพื่อตัด 404 `/favicon.ico` ที่ทำให้ test 1 แดง (ไม่ใช่ asset เกม).
4. **Pass-and-play ต้องกดยืนยัน handoff ครั้งแรกก่อนเริ่มเทิร์น** (overlay ถูกต้องตาม privacy) — test 4 ปรับให้ confirm ก่อนเลือกโหมด.
5. **vite copy workaround**: `public/desktop.ini` เป็น cloud placeholder ของ Google Drive ทำให้ `copyDir` โยน `ENOENT ... copyfile`; `vite.config.ts` ปิด `copyPublicDir` แล้ว copy เองพร้อม filter `desktop.ini`.
6. `chunkSizeWarningLimit: 750` ตั้งไว้เหนือ `three-vendor` 683.73 kB → build ไม่มี warning (ตรงตาม M5 ที่ต้องการ split three ออกจาก bundle หลัก).

## จุดที่อยากให้ตรวจ

- ภาพ 5 ไฟล์ใน `test-results/` ว่า UI ตรงตาม vision (โดยเฉพาะ mobile bubble pill และ settings/history).
- การตัดสินใจ 3–5 ผู้เล่น: ถ้าต้องการ 2 จริง ต้องแก้ sim (นอก scope/ห้าม) และขัดกฎเกม.
- `src/oasis/hud.ts` render logic ทั้งไฟล์ (rewrite ใหญ่) — ตรวจว่าไม่มี dead code/ปุ่มค้าง.
