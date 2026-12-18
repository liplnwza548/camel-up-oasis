# Oasis 3D v6.1 — Post-Mortem & 9-Dimension RCA

- **Date:** 2026-12-17
- **Project:** `H:\ไดรฟ์ของฉัน\บีน\20_projects\Camel Up 2nd Edition`
- **Scope:** v6.1 BGA-Mobile polish (P0 + P1) หลังส่งมอบ v6 Cinematic Edition
- **สถานะ:** แก้โค้ดและผ่าน verification gates ครบทุกข้อแล้ว (typecheck, vitest, build, Playwright 12/12)
- **Guardrails:** ไม่แก้ `src/sim/`, `src/ai/`, `.env`, `public/oasis_glb/`, `public/oasis_v5/`, `public/oasis_v6/`, `desktop.ini`, `oasis-v2-gemini/`, `phase10-gemini/`; ไม่ได้รัน `npm install`/`npm ci`

---

## 1. Symptoms & Impact (อาการและผลกระทบ)

| กลุ่ม | อาการที่พบ | ผลกระทบต่อผู้เล่น |
|---|---|---|
| P0 Animation | อูฐกระโดดทะลุเพื่อน/วาร์ปขึ้นกอง, อูฐบ้าวน `1→15` บินตัดกลางพีระมิด, อูฐเข้าเส้นชัย `>16` ซ้อนจุดเดียวกัน | เกมดูพังและอ่านอันดับผิด |
| P0 Online | คิว commit ออนไลน์หลายรายการเล่นในสถานะล่าสุดเดียวกัน, กด action ระหว่าง `busy`/`legBanner` ได้ | กระดานวาร์ปและคำสั่งชนกัน |
| P0 Cut-in | `legEnd` เด้งซ้ำกับหน้าสรุปขา, Cut-in อยู่กลางจอ `top: 47%` บังอูฐ, ภาพ 16:10 ถูกครอป, ตัวอักษรเล็ก 10px, หายเร็ว 550ms ที่ 2x, `dieCallout` ค้างตอนอูฐบ้า | รบกวนการอ่านกระดานและสปอยล์/ซ้อนข้อความ |
| P0 HUD | `.is-cinematic` ซ่อน bottom dock ทุกเทิร์นบอท, ปุ่ม 🎉 ชนแถบล่าง, โชว์แอ็กชันบอทใน status pill, ชิปการ์ดถูกตัด | ดูการ์ด/สลับแท็บไม่ได้ระหว่างเทิร์นบอทและกดพลาดง่าย |
| P1 Layout | มือถือปุ่มมุมขวาเป็น 2 แถว, แถบอันดับกับลูกเต๋าแยกกัน, `✓` บังแต้มเต๋า, `margin-top: -54px` ทับชื่อ 5 คนบนคอม, หน้า Setup 1280×720 ปุ่มวิธีเล่นตกขอบ | เปลืองพื้นที่กระดาน 3D และอ่านข้อมูลไม่ครบ |
| P1 Pacing/Input | จังหวะ 1x ช้า, บอลลูนคำพูดถูกตั้งเวลาไว้ล่วงหน้า, ปุ่มทอยไม่มี `+1🪙`, ลากจอแล้วพีระมิดยังรับ tap, Party Sheet ปิดยาก | เกมไม่ลื่นและรู้สึกไม่ตอบสนอง |
| P1 Audio/3D | `bgm-oasis.mp3` ยาว 39.2s (ไม่ได้ครบ 16 บาร์), `playbackRate=1.07` ทำให้เพี้ยน, ไม่มี compressor, iOS `interrupted` ไม่ถูก resume, โหลดเสียงชนกัน, ไฟล์เสียงตาย 4 ไฟล์, `dieG` ลูกใต้ `pyrG`, แท่งไฮไลต์สว่างบังเลขช่อง | เสียงสะดุด/เพี้ยน, ทรัพยากรเสียงไม่นิ่ง, เต๋าสั่นตามพีระมิด, เลขช่องอ่านยาก |

---

## 2. Detection & Baseline (การตรวจพบและเส้นฐาน)

- ตรวจจากรีวิวโค้ด v6 เทียบกับ Symptom list ของ v6.1 โดยตรงใน `oasisScene.ts`, `oasisApp.ts`, `hud.ts`, `oasis.css`, `audio.ts`, `scripts/generate_oasis_audio.py`
- ตรวจไฟล์เสียงจริงด้วย `ffprobe`: ก่อนแก้ `bgm-oasis.mp3` = **39.200000s** (ไม่ได้ 40.0s ตาม 16 บาร์ที่ 96 BPM)
- ตรวจไฟล์ Cut-in WebP 4 ไฟล์: 480×300 (16:10) ขนาด 22,904–34,610 bytes อยู่ใน budget
- ตรวจ UI ด้วย Playwright ที่ 1280×720 และ 390×844:
  - ปุ่ม Setup "วิธีเล่น" แสดงผลครบทั้ง 4 และ 5 ผู้เล่นหลังแก้ (bottom 636px / 659px จาก viewport 720px)
  - ตรวจ DOM geometry/texture ระหว่างเทิร์นออนไลน์ พบ transient geometries 151 → 137 ระหว่าง rerun ครั้งแรกของ gate สุดท้าย
- `git diff -- src/sim src/ai` = 0 บรรทัดตลอดงาน

---

## 3. Root Cause Analysis (สาเหตุราก)

### 3.1 Scene/Animation
- `playEvents` เก็บ `STACK_LANDED` ไว้ในตัวแปร `pendingLand` เดียว และคำนวณความสูงปลายทางด้วย index ของ unit (`j`) แทนที่จะอ่านความสูงกองจริงจาก `preStacks` ทำให้อูฐที่อยู่บนกองตกลงมาที่พื้นระหว่าง hop แรกแล้วกระโดดขึ้นไปใหม่ (วาร์ป/ทะลุเพื่อน)
- `computeHopSpaces` clamp ปลายทางเป็น `1..16` เสมอ: `from=1,to=15,dir=-1` ได้ `[]` แล้ว `playEvents` fallback เป็น `[15]` → บินตรงข้ามพีระมิด; ปลายทาง `17/18/19` ถูก clamp เป็น `16` เหมือนกันหมด → ซ้อนจุดเดียวกัน
- `CAMEL_MOVED` ไม่ได้อ่าน `STACK_LANDED.mode = 'UNDER'` อย่างแม่นยำเมื่อเทียบกับ snapshot ต่อ commit; จำเป็นต้อง pair event กับ `STACK_LANDED` ของ move นั้นแบบ lookahead/paired
- `dieG` ถูกเพิ่มเป็นลูกของ `pyrG` ทั้งตอน build และหลังโหลด GLB จึงรับ `pyrG.rotation`/`position` จากการเขย่าพีระมิดไปด้วย
- `burst`, die animation, ring และ `throwProp` สร้าง/ทำลาย `BufferGeometry` ใหม่ทุกครั้ง ทำให้ `renderer.info.memory.geometries` แกว่งระหว่างแอนิเมชัน (พบ 151 → 137 ในเทสต์ memory)

### 3.2 Online / State Queue
- `commitQueue` เก็บแค่ `events`; ตอน `drainOnlineCommits` เรียก `playEvents(events)` โดย `finalState` คือ `this.session.state` ปัจจุบันที่อาจถูกรวม commit ถัดไปแล้ว → ทุก item เล่นกับสถานะใหม่สุดและวาร์ป
- `submitOnlineIntent` ไม่มี guard `busy || legBanner` ทำให้คำสั่งซ้อนระหว่างแอนิเมชัน

### 3.3 Cut-in / HUD
- `LEG_ENDED` ยิง `onCutIn({kind:'legEnd'})` ทั้งที่ HUD มี leg summary modal ที่ใช้ Art เดียวกันอยู่แล้ว
- CSS `.oasis-cutin-layer` ตั้ง `top: 47%; transform: translate(-50%,-50%)` กลางกระดาน; `.oasis-cutin-art-wrap` 92×82 (มือถือ) กับ `object-fit: cover`; `.oasis-cutin-sub` 10px; timer ขั้นต่ำ 120ms และที่ 2x เหลือ 550ms
- `showCutIn` ไม่ล้าง `dieCallout` เมื่อชนิดเป็น `crazy`
- `.is-cinematic` ตั้ง `opacity: 0; transform: translateY(24px); pointer-events:none !important` ให้ dock ทั้งแถบ ทำให้ทุกเทิร์นบอทดูการ์ด/สลับแท็บไม่ได้
- Party FAB อยู่ offset ต่ำกว่า dock (เช่น มือถือ 844px: FAB ล่าง 646px ขณะ dock เริ่ม 621px → ทับกัน 25px)
- `HistoryEntry` ไม่มี actor kind ทำให้ status pill แสดงแอ็กชันของบอท; และ normalized kind ของ local bot คือ `easy/normal/hard` ไม่ใช่ `'bot'`
- `.oasis-status-chips` ไม่มี `overflow-x: auto` และ `flex-shrink` ถูกตัดใน status pill

### 3.4 Audio
- `build_bgm()` ใช้ `loopify(track, 0.8)` ซึ่งย่อความยาว 40.0 → 39.2s; drone มี `attack_env` และคลื่นไม่ลงตัวเป็นจำนวนรอบใน 40s; event ท้ายบาร์ถูก `place` ตัดทิ้งที่ขอบ
- `setTension()` และ `startLoop()` ตั้ง `playbackRate=1.07` กับ MP3 → pitch เปลี่ยน
- ไม่มี `DynamicsCompressorNode`; `visibilityHandler`/`ensureCtx` เช็คแค่ `suspended` ไม่รองรับ `interrupted` ของ iOS; `unlock()` เรียก `ensureBgmPlaying()` ระหว่าง `preload()` ยังโหลดไม่เสร็จ → procedural BGM เริ่มชนกับ MP3
- 4 ไฟล์เสียง (`sfx-die-rattle`, `sfx-die-land`, `sfx-leg-bet`, `sfx-ui-tab`) อยู่ใน manifest แต่ไม่มี caller
- `sfx-coin`/`sfx-victory` มีพลังงานสูงจัด, `sfx-pyramid-shake` ขาด mids, `sfx-tile-cheer` แหลมและแข็ง
- Highlight rig มี beacon additive opacity 0.24 + disc 0.5 ทำให้เลขช่องจาง

### 3.5 Layout/Input/Speech
- Mobile utility ใช้ grid 3 คอลัมน์กับ 5 ปุ่ม → 2 แถว; standings/dice เป็นสองแถว; `.oasis-die-pip.is-rolled::after` มี `✓` ทับ
- Desktop มี legacy override `.oasis-standings-bar { margin-top: -54px !important; }` ทับชื่อผู้เล่น 5 คน; Setup card ใช้ padding 20px และระยะห่างเต็ม ทำให้ปุ่มท้าย modal หลุดขอบ 720px
- `triggerEventReactions` ตั้ง `setTimeout` พูดข้อความจาก event list ตั้งแต่เริ่ม intent (สปอยล์ Crazy/Carry/Tile) แทนที่จะผูกกับ callback ตอนแอนิเมชันถึงจังหวะจริง
- Pointer drag เช็คระยะทีละ event และอัปเดต `lx/ly` ทุกครั้ง ทำให้ลากช้า ๆ อาจไม่ทำให้ `mv` เป็นจริง และยังนับเป็น tap; ไม่มี outside pointerdown handler ให้ Party Sheet

---

## 4. Contributing Factors (ปัจจัยร่วม)

1. **Single mutable visual state:** v6 อ่าน state สด ๆ ระหว่างคิว online และไม่มี snapshot ต่อ commit
2. **Implicit clamping:** helper เส้นทางอูฐถูกออกแบบให้ clamp `1..16` แต่ scene นำตำแหน่งจริง `>16/<1` มาใช้ต่อ ทำให้ abstraction ไม่ตรงกัน
3. **CSS cascade/legacy overrides:** มีกฎ v5 ค้างอยู่ (`margin-top:-54px`, พิกัด Cut-in/Mobile FAB) ชนกับโครงสร้าง v6 ใหม่
4. **Temporal test race:** เทสต์ memory ของ online ถ่าย `before` ขณะแอนิเมชันเทิร์นก่อนยังไม่จบ และการเร่งความเร็ว v6.1 ทำให้ transient geometry ถูก dispose หมดก่อน `after` → ผลต่าง 14 (ไม่ใช่ leak แต่เป็น allocation churn)
5. **No negative regression tests:** helper tests เดิมยืนยันพฤติกรรม clamp เดิม (16) และไม่มีเทสต์ wrap `1→15`, finish overshoot แยกจุด, snapshot queue, dock visibility, setup viewport
6. **Audio loop math:** การทำ crossfade แบบหั่นความยาวทิ้ง (shorten) โดยไม่ชดเชยความยาวทำให้ loop ไม่ครบ 16 บาร์

---

## 5. Corrective Actions (การแก้ไขจริง)

### P0
- **`src/oasis/oasisScene.ts`**
  - เพิ่ม `rawSpacePos/rawSpaceAngle/rawSpaceRadius` แยกจุด finish `>16` และ `<1` ไม่ให้ซ้อนช่อง 16
  - เขียน `computeHopSpaces` ใหม่: forward เกิน 16 คงขั้น `17,18,...`; backward wrap เช่น `1→15` เดินผ่าน `16` (`[16,15]`) ไม่ตัดกลางพีระมิด
  - `playEvents` pair `STACK_LANDED` กับ `CAMEL_MOVED` (`findLandingForMove` + lookahead fallback) รองรับ `mode: 'UNDER'` ของไทล์ `-1`
  - คำนวณ hop จาก `preStacks` จริง: เก็บ base height ของ unit, interpolate ขึ้นกองปลายทาง, เพิ่ม `arcLift` ตามความสูงกองของช่องกลาง, อัปเดต `preStacks` หลังจบ move
  - `syncState` วางอูฐ/มงกุฎด้วย `rawSpacePos(rawKey)` และ `facingFor`
  - แยก `dieG` ออกจาก `pyrG` (`sc.add(this.dieG, this.pyrG)`, ไม่ add เข้า `pyrG`)
  - เพิ่ม shared FX geometry pool (`fxDieGeo`, `fxDustGeo`, `fxCoinGeo`, `fxDieRingGeo`, `fxTileRingGeo`) พร้อม warm-up เฟรมแรก และ `disposeFxMaterial()` ไม่ dispose shared geometry
  - ลด opacity ของ highlight rig (disc/outer/inner/beacon/chevron) ให้เลขช่องชัด
  - ปรับ `drag > 8px` ก่อนนับเป็นลาก, `TILE_TRIGGERED` เริ่ม Cut-in/ring/camera nudge พร้อมอูฐกระโดดด้วย `runTileTriggeredFx` + `effects` wait ตอนจบ, ลบ `onCutIn('legEnd')`
  - เวลาใหม่: pyramid shake 320ms, die bounce 360ms, camel hop 260ms, die hold 340ms/fade 160ms, tile place 260ms, payout 240ms, race 420ms (หาร `sp`)
- **`src/oasis/oasisApp.ts`**
  - `commitQueue: {events, state, actorIdx}[]`; `structuredClone(sess.state)` ต่อ commit; `drainOnlineCommits` ใช้ `item.state` และ `try/finally`
  - `submitOnlineIntent`: `if (this.busy || this.legBanner) return;`
  - `showCutIn`: ขั้นต่ำ `Math.max(700, Math.round(1100 / this.speed))`; ถ้า `crazy` ล้าง `dieCallout` + timer
  - ย้ายคำพูด event-driven ไปที่ `onDieReveal`, `onCamelMoved`, `onTileTriggered`; ลบ `setTimeout` สปอยล์ใน `triggerEventReactions`
  - normalise `actorKind` เป็น `human`/`bot` สำหรับ history
  - bot delay 1x = 380ms (2x = 180ms)
  - เรียก `playLegBet()` / `playCardTake()` แยกกัน; `onUiTab` ต่อ `playUiTab()`
- **`src/oasis/hud.ts` / `src/oasis/oasis.css`**
  - dock ไม่ถูกซ่อนใน `.is-cinematic` อีก; คง opacity 1/transform none; tabs + status clickable, ปุ่ม action ใช้ `canActNow()`
  - เพิ่ม `busyGuardUntil = now + 180ms` หลัง busy จบ แล้ว re-render ปุ่ม
  - status pill: ซ่อน action เมื่อ `latestEntry.actorKind === 'bot'`; `.oasis-status-chips` เป็น horizontal scroll; คง `data-testid` เดิม
  - ปุ่ม `+1🪙` ใน roll button; roll/tile/overall buttons ใช้ guard
  - mobile utility เหลือ 3 ปุ่มแถวเดียว (speed, history, settings); ปุ่ม mute/rules ยังอยู่ใน DOM แต่ซ่อนบนมือถือและเข้าถึงวิธีเล่นผ่าน settings
  - รวม standings + dice ใน `.oasis-top-strip` เดียว คง `data-testid="standings-bar"` และ `data-testid="dice-tracker"`
  - ลบ `✓` `.is-rolled::after`; ลบ `margin-top:-54px`; เพิ่ม compact `.oasis-start-card` สำหรับ desktop ≤780px
  - `.oasis-cutin-layer` ถูก anchor ใต้ top HUD แบบ dynamic (`topEl.getBoundingClientRect().bottom + 4`) + fallback CSS; art wrap 16:10 เดสก์ท็อป 144×90 / มือถือ 112×70 `object-fit: contain`; `.oasis-cutin-sub` ≥12px
  - Party FAB ยกพ้น dock (เดสก์ท็อป bottom 286px / มือถือ 238px; sheet 344/296px); ซ่อน Party ทั้งหมดใน Solo; เพิ่ม document pointerdown นอก sheet เพื่อปิด
- **`src/oasis/oasis.css` / `hud.ts`** เพิ่ม layout guard สำหรับ Setup 1280×720 (4 และ 5 ผู้เล่น)

### P1
- **`scripts/generate_oasis_audio.py`**
  - `build_bgm()` ผลิตความยาว exact 40.0s (16 bars @96BPM), ใช้ `place_wrap()` พับหางโน้ตกลับต้น loop และ quantize drone เป็นจำนวนรอบเต็มใน 40s → seamless; ไม่ใช้ `loopify` กับ BGM
  - EQ: `sfx-pyramid-shake` เพิ่ม mid band 720Hz + body; `sfx-coin` ลด partial สูง + lowpass 4.6kHz; `sfx-victory` ตัดโน้มสูง/ลด swell + lowpass 4.8kHz; `sfx-tile-cheer` ลด band แหลม เพิ่ม warm octave/low-mid + lowpass 4.3kHz
  - คงไฟล์ SFX 18 ไฟล์ (รวม 4 ไฟล์เดิม) เพื่อไม่ให้ manifest/test เดิมพัง
- **`src/oasis/audio.ts`**
  - ลบ `playbackRate=1.07` ทั้งหมด (tension มีผลเฉพาะ procedural fallback interval; `startLoop` ตั้ง rate 1)
  - เพิ่ม `DynamicsCompressorNode` (threshold -16, knee 18, ratio 3.5, attack 0.004, release 0.18) ระหว่าง master กับ destination
  - รองรับ iOS state `'interrupted'` ใน `isInterruptedOrSuspended` + coalesced `resumePromise`; visibility resume + reload BGM
  - `preload` มี `try/finally`, `ensureBgmPlaying`/`unlock` เช็ค `loading` กันโหลดชน
  - เพิ่ม/เรียกใช้ `playDieRattle`, `playDieLand`, `playLegBet`, `playUiTab` ให้ไฟล์เสียงตายทั้ง 4 ถูกใช้งานจริง

---

## 6. Verification Evidence (หลักฐานการตรวจ)

> รันตามลำดับหลังแก้โค้ดครบชุด (และรันซ้ำหลังแก้ shared geometry pool)

| # | คำสั่ง | Exit | ผลลัพธ์จริง |
|---|---|---|---|
| 1 | `git diff -- src/sim src/ai` | 0 | 0 บรรทัด (empty) |
| 2 | `npm run typecheck` | 0 | `tsc --noEmit` ผ่าน |
| 3 | `npx vitest run --exclude tests/soak.test.ts` | 0 | 13 test files passed, 1 skipped; **153 tests passed, 1 skipped**; `tests/oasis-v6.test.ts` 17 tests passed |
| 4 | `npm run build` | 0 | `vite v5.4.21`, 105 modules transformed, built in ~6.37s |
| 5 | `npx playwright test tests/browser/oasis.spec.ts tests/browser/oasis-v4-online.spec.ts` | 0 | **12/12 passed (1.2m)**; mobile 390×844 speech-bubble overlap = 0 |

### Dist / Asset checks (หลัง build รอบสุดท้าย)
- `dist/oasis_v6/*.webp` = **4** ไฟล์ (cutin-cheer/boo/crazy/leg-end, 22,904–34,610 bytes)
- `dist/oasis_v5/*.webp` = **15** ไฟล์
- `dist/audio/*.mp3` = **20** ไฟล์ (18 SFX + bgm + amb)
- `dist/oasis_glb/*.glb` = **4** ไฟล์
- `supabase.co` พบใน `dist/assets/oasisApp-4iBNH9kS.js` = **True**
- `ffprobe dist/audio/bgm-oasis.mp3` = **40.000000s**
- `scripts/generate_oasis_audio.py` รันสำเร็จสร้าง 20 ไฟล์; `bgm-oasis.mp3` 561,050 bytes
- ตรวจ seam หลัง decode: sample diff ข้ามขอบ 45 (median diff ภายใน 125) → ไม่มี click discontinuity

### พิเศษที่ตรวจระหว่างทาง
- Setup 1280×720: ปุ่ม `setup-howto-btn` อยู่ใน viewport ทั้ง 4 ผู้เล่น (bottom 636px) และ 5 ผู้เล่น (bottom 659px); `scrollHeight == clientHeight` ทั้งสองแบบ
- Mobile 390×844: `document.documentElement.scrollWidth == clientWidth` (390), `scrollHeight == clientHeight` (844); top strip 334.6px, ปุ่มมุมขวาแสดง 3 ปุ่ม (speed/history/settings), roll reward `+1🪙`
- Cut-in mobile: layer top 116px (ใต้ top strip bottom 111.6px), art 112×70 ratio 16:10 `object-fit: contain`, subtitle computed 12px
- Busy state: dock opacity 1 / display flex / roll disabled / tab enabled+pointer auto; หลัง busy ว่างมี guard 180ms
- Party FAB ขณะ dock top 621px: FAB rect y=556–606 (gap 15px), ไม่ทับ dock; Solo FAB count 0; แตะนอก sheet ปิดได้
- Cut-in ที่ 2x ยังแสดงที่ 520ms และหายไปที่ 780ms; crazy cut-in มี `dieCallout` = 0

### หมายเหตุระหว่าง final gates (ความโปร่งใส)
- รอบ full Playwright แรกของ final gate พบ `tests/browser/oasis-v4-online.spec.ts` test 3 ล้มด้วย `geometries 151 -> 137` เนื่องจาก transient FX geometry ถูกสร้าง/ทิ้งระหว่าง roll animation กับ `before` snapshot
- แก้ที่ต้นเหตุด้วย shared FX geometry pool + `disposeFxMaterial` (ไม่ dispose shared geometry) แล้วรัน test เดิมซ้ำ `--repeat-each=3` ผ่าน 3/3 และ full suite ผ่าน 12/12 โดยไม่แก้หรืออ่อน assertion ใด ๆ

---

## 7. Test Gaps & Regression Guards (ช่องว่างเทสต์และตัวกันพลาด)

เพิ่มใน `tests/oasis-v6.test.ts` (17 tests ทั้งไฟล์) ได้แก่:
1. `computeHopSpaces(1,15,-1) === [16,15]` และ `(2,15,-1) === [1,16,15]` กันบั๊กบินทะลุพีระมิด
2. finish overshoot `(15,18) → [16,17,18]`, `(14,19) → [15..19]`, `(16,18) → [17,18]` กันซ้อนจุดเดียวกัน
3. Static regression guards: `structuredClone(sess.state)` + `await scene.playEvents(item.events, item.state...)`, `submitOnlineIntent` busy/legBanner guard
4. ไม่มี `kind: 'legEnd'` cut-in ซ้ำ; ยังมี `computeHopSpaces`, `findLandingForMove`, `rawSpacePos`
5. Cut-in CSS 16:10 + contain + subtitle ≥12px + timer ≥700ms + ไม่มี `top:47%`
6. Bottom dock ไม่มี `opacity:0` ใน `.is-cinematic`; มี `busyGuardUntil = nowMs + 180`; `canActNow()`; `latestEntry?.actorKind !== 'bot'`
7. Normalise actorKind ของ local bot (`easy/normal/hard` → `bot`)
8. Audio methods ครบรวม 4 ไฟล์เสียงที่เคยตาย; manifest ยังตรงกับไฟล์บนดิสก์

**Test gap ที่ยังเหลือ (ยอมรับ):** ไม่มี visual regression screenshot test สำหรับพาธ Cut-in ระหว่างเทิร์นจริง (ปัจจุบันตรวจผ่าน DOM/geometry/custom checks) และไม่มี automated audio spectral test สำหรับ EQ

---

## 8. Preventive Controls (มาตรการป้องกันระยะยาว)

- ก่อนแก้ animation scene ให้ยึด invariants: `preStacks` เป็น source of truth ระหว่าง event batch; `STACK_LANDED` ต้อง pair กับ `CAMEL_MOVED`; `rawSpacePos` ต้องรับผิดชอบพิกัด finish นอก 1..16
- ห้ามสร้าง `BufferGeometry` ใหม่ใน hot path ของ FX; ใช้ shared geometry pool และ dispose เฉพาะ material/map; ถ้าเพิ่ม FX ชนิดใหม่ให้เพิ่มใน warm-up + dispose ตอน `dispose()`
- Online queue ต้องเก็บ snapshot ต่อ commit และทุก `playEvents` ต้องรับ state ของ item นั้น ไม่ใช้ state สด
- UI CSS: หลีกเลี่ยง `top` แบบ magic percentage กับ overlay ที่เกี่ยวกับกระดาน; ใช้ anchor จาก HUD จริง; ทุกครั้งที่แตะ breakpoint ให้วัด `1280×720` และ `390×844` ทั้ง Setup และ gameplay
- Audio: ห้ามใช้ `playbackRate` กับไฟล์เพลงที่มีโน้ต (ใช้เฉพาะ SFX variation); loop เพลงต้องคำนวณความยาวเป็นจำนวนบาร์เป๊ะและทดสอบด้วย `ffprobe`
- รัน gates ตามลำดับเดิมก่อนเขียน Post-Mortem/ส่งงาน และรักษา `git diff -- src/sim src/ai` = 0

---

## 9. Residual Risks & Follow-ups (ความเสี่ยงคงเหลือและงานถัดไป)

| ระดับ | เรื่อง | หมายเหตุ/แนวทาง |
|---|---|---|
| ต่ำ | Cut-in overlay บนเดสก์ท็อปวางใต้ top strip (y≈140) อาจทับขอบบนสุดของวงล้อ 3D หากมีอูฐอยู่ช่องบนสุดพอดี | เป็นการย้ายขึ้นจากกลางจอตามบรีฟ; ตรวจ DOM ยืนยันแล้วว่าอยู่ใต้ HUD และไม่ใช่ `top:47%` |
| ต่ำ | `sfx-coin`/`sfx-victory` ยังมีโทนสว่างตามธรรมชาติของเหรียญ/แฟนแฟร์ แต่ลด high partial และ lowpass แล้ว | ยังไม่มี automated spectral test; ควรฟังจริงบนมือถืออีกครั้ง |
| ต่ำ | `desktop.ini` ของ Windows ยังมีอยู่ใน `public/` และสำเนาใน `dist/` ตามนโยบายห้ามแตะไฟล์ระบบ | ไม่อยู่ในขอบเขต deploy รอบนี้; ถ้าจะ deploy จริงให้คัดกรองตอน copy deployment แบบเดิม |
| ต่ำ | `loopify` ยังใช้กับ `amb-oasis.mp3` (24.0s จาก 25s) ไม่ได้แก้ตามบรีฟ | ไม่กระทบ BGM 16 บาร์; ถ้าต้องการ ambience ยาวเป๊ะค่อยแก้แยก |
| ข้อมูล | รอบ v6.1 นี้ไม่ได้ deploy ขึ้น `gh-pages` | ทำเฉพาะแก้ + verification + Post-Mortem ตามคำสั่ง; `dist/` ถูก build ไว้พร้อม deploy แล้ว |

---

## สรุปหนึ่งบรรทัด

v6.1 แก้ P0 ทั้งหมด (อูฐ/กอง/เส้นชัย, online snapshot, Cut-in, dock/status/party) และ P1 (HUD 3 ปุ่ม/แถบรวม/Setup fit, pacing/input, BGM 40.0s ไม่เพี้ยน + compressor/iOS/โหลดชน, ไฟล์เสียงตายถูกใช้ครบ, dieG แยกจากพีระมิด, ลดแสงไฮไลต์) โดยผ่าน gates ครบ: typecheck 0, vitest 153 passed, build 0, Playwright 12/12 และ `git diff src/sim src/ai` = 0
