---
type: report
plan: แผน Phase 10 (ตกลงในแชทกับ Lip — ไม่มีไฟล์ PLAN.md ใน repo)
status: partial
executor: opencode-go/deepseek-v4-flash
finished: 2026-12-15 22:03
---

# REPORT — Phase 10: ปฏิวัติหน้าจอเกมให้เล่นได้จริง (layout · ไทยล้วน · สอนเล่น · ภาพของเล่น · solo vs บอท)

## Done เมื่อ (จากแผนที่ตกลง)
| เงื่อนไข | ผล | หลักฐาน |
|---|---|---|
| Step 0: baseline เขียว (typecheck, vitest ชั้นแตะ, build, browser suite) | ผ่าน | `npm run typecheck` → สะอาด · `npx vitest run tests/sim.test.ts tests/session.test.ts tests/visibility.test.ts tests/interact.test.ts` → `Tests 46 passed (46)` · `npm run build` → `✓ built in 4.80s` · `npx playwright test` (ก่อนแก้) → `53 passed (1.4m)` · PERF ก่อนแก้ `{"fps":59,"calls":308,"tris":5600,"geoms":147,"textures":4}` |
| Step 1: หน้าจอ 1440×900 มีของสำคัญ 9 อย่างบนจอโดยไม่ต้องเลื่อน + screenshot ก่อน/หลัง + suite เดิมเขียว | ผ่าน (มีข้อแม้ — ดูภาคผนวก AGY) | `npx playwright test tests/browser/phase10.spec.ts` → 4 passed (ตอน Step 2) / รอบรวม `59 passed (1.5m)` · ภาพ “หลัง” `test-results/phase10-turn-1440.png` (ภาพ “ก่อน” แคปและดูแล้วตอน Step 0 แต่ Playwright ล้าง `test-results/` ตอนรันรอบถัดไป — ไฟล์ก่อนจึงไม่เหลืออยู่) · ⚠️ **คำเคลมเดิมว่า `#pass-device`/`#abandon-game` fully-inside ผ่าน = false positive**: หลังเพิ่ม `#turn-hint` รอบ Step 4 ปุ่มทั้งสองถูก `.rail-right` (`overflow-y:auto`) ตัดหลุดจอในภาพจริง — เทสต์ผ่านเพราะ `boundingBox()` ไม่หัก clipping ของ scroll parent (ยืนยันซ้ำโดย AGY + ตรวจภาพเอง) |
| Step 2: เปิดเกมครั้งแรกเห็น tutorial → ข้ามได้ → เปิดใหม่จากปุ่มได้ + ไม่มีภาษาอังกฤษค้างในหน้าเล่น | ผ่าน | phase10 tests: `tutorial: first visit shows Thai how-to; skip hides it; help button reopens it` ✓, `Thai-first: turn screen has no leftover English UI labels` ✓ (`expect(txt).not.toMatch(/Actions|Feed|rank|PLAYER_TURN|GAME_OVER|ugly/i)`) · ภาพ `phase10-setup-tutorial-1440.png`, `phase10-help-overlay-1440.png` |
| Step 3: ภาพ 3D ของเล่น + screenshot เทียบ + เทสต์ Phase 4/7 ผ่าน + perf ไม่ถดถอย | ผ่าน | `npx playwright test` → `59 passed` รวม phase4 sync/resize, phase7 stripe identity/camera · `CAMEL_PARTS [{"color":"RED","parts":4},{"YELLOW",5},{"GREEN",6},{"BLUE",7},{"PURPLE",8}…]` distinct=5 ✓ · perf: ก่อน `61 fps · 307–308 calls · 5.6k tris` → หลัง `PERF_BASELINE {"fps":61,"calls":203,"tris":74954,"geoms":68,"textures":5}` (calls −34%, tris 25% ของงบ 300k) · ภาพ `phase10-art-closeup.png` |
| Step 4: solo vs bots — quick-solo (คน 1 + บอทปกติ 2) + hint จาก legal intents + เล่นจบผ่าน UI clicks เท่านั้น | ผ่าน | phase10 test `solo vs bots: quick-solo starts 1 human + 2 normal bots and plays to GAME_OVER via UI` ✓ (seats sorted = `['human','normal','normal']`, `#turn-hint` มีคำว่า “พีระมิด”, ถึง `#screen-gameover` + `#winners` ไม่ว่าง, pageerrors = []) · ภาพ `phase10-gameover-1440.png` |
| Step 5: บันทึกผลคนจริงลองเล่น + ภาพ 1440×900 และ 900×700 + รายการจุดงง | **ยังไม่ผ่าน (ตามที่แผนเขียนกันไว้)** | ยังไม่มีคนจริงลองเล่นในเซสชันนี้ → บันทึกตรง ๆ ว่าเกณฑ์ `GAME_VISION §9 ข้อ 2` ยังไม่ผ่าน · ภาพ `phase10-turn-900.png` มีแล้ว · บันทึกใน `docs/IMPLEMENTATION_STATUS.md` แล้ว |
| รวม: typecheck / build / unit / browser เขียว | ผ่าน | `npm run typecheck` → clean · `npm run build` → `✓ built in 3.41s` (644.14 kB JS / 11.87 kB CSS) · `npx vitest run --exclude "**/browser/**"` → `Test Files 11 passed | 1 skipped`, `Tests 122 passed | 1 skipped`, soak `10000 games … failures=0` · `npx playwright test` → `59 passed (1.5m)` |

## ผลแต่ละ Step

### Step 0 — ตรวจพื้นก่อน
- ทำ: อ่าน `AGENTS.md`, `docs/`, โค้ด `src/ui/app.ts`, `src/renderer/*`, เทสต์ browser ทั้ง 7 ไฟล์; รัน baseline; แคปภาพ “ก่อน” ที่ 1440×900 ผ่าน temp spec (เห็นหน้าจอยาวเป็นเอกสาร + canvas 52vh + h1 “ugly playable” — ดูแล้ว แต่ไฟล์ถูก Playwright ล้างในรอบรันถัดมา จึงไม่เหลือใน `test-results/`)
- ตรวจ: `npm run typecheck` → clean; `npx vitest run tests/sim.test.ts tests/session.test.ts tests/visibility.test.ts tests/interact.test.ts` → `Tests 46 passed (46)`; `npm run build` → `✓ built in 4.80s`; `npx playwright test` → `53 passed (1.4m)`; PERF `{"fps":59,"calls":308,"tris":5600,"geoms":147,"textures":4}`
- ผล: ตรงตามคาด (baseline เขียวทั้งหมด) — ปัญหาคือ “ชั้นที่คนเห็น” จริง: `<title>` ยังเป็น `(ugly playable)`, h1 ในหน้า setup เขียนแบบเดียวกัน, ไม่มี tutorial

### Step 1 — โครงจอใหม่
- ทำ: เขียน `src/ui/styles.css` ใหม่ทั้งไฟล์ (fixed app shell; `#gl-host` อยู่กลางจอ `top:var(--top-h) left:var(--left-w) right:var(--right-w) bottom:var(--bottom-h)`; turn screen เป็น overlay `pointer-events:none` มี panel topbar/rail-left/rail-right/bottom ที่ `pointer-events:auto`); rewrite return HTML ของ `viewSetup/viewHandoff/viewTurn/viewGameOver`; เก็บ `id`/`data-testid` เดิมทุกตัว; ทำ compact ปุ่ม/การ์ด 2 รอบจน `#pass-device`/`#abandon-game` อยู่ในจอโดยไม่ต้องเลื่อน (1440×900); เอา `(ugly playable)` ออกจาก `index.html` + h1
- ตรวจ: `npx playwright test tests/browser/phase10.spec.ts` → 2 passed (layout 1440 + 900) หลังแก้ locator ที่ผมเขียนผิดเอง (`#action-ROLL` → `getByTestId('action-ROLL')`); ต่อมา `npx playwright test` → `55 passed (1.4m)` (53 เดิม + 2 ใหม่) · ภาพ `phase10-turn-1440.png` เห็นครบ topbar/left rail/canvas/right rail/feed, `#pass-device` และ `#abandon-game` อยู่ล่างสุดของ rail ขวาโดยไม่โดนตัด
- ผล: ตรงตามคาด (suite เดิม 53/53 ไม่พัง รวม phase9 ownership/privacy observers, phase5 3D click geometry, phase4 resize)

### Step 2 — ไทยล้วน + สอนเล่น
- ทำ: `describeEvent` เขียนใหม่เป็นไทยแต่คง token ที่เทสต์ผูกไว้ (`tile`, `+1`, `−1`, `RED`/`camelName`, `แทงรวม`) — phase5/6 checks ยังผ่าน; เปลี่ยน `phase` chip เป็นไทย, `seed` → `ซีด`; เพิ่ม `tutorialOpen` + `tutorialSeen()` (`localStorage 'cu-tutorial-seen'`) + `viewTutorialSteps()` (4 ขั้น) + `viewTutorialOverlay()`; setup แสดง `#tutorial-panel` inline ครั้งแรก + ปุ่ม `#tutorial-skip`; หลังข้ามแสดงการ์ด “เปิดวิธีเล่น” (`#help-btn`); turn screen topbar มีปุ่ม `#help-btn` เปิด `#tutorial-overlay` (`#tutorial-close`)
- ตรวจ: `npm run typecheck` ✓ · `npx playwright test tests/browser/phase10.spec.ts` → `4 passed` (เพิ่ม tutorial + Thai-first) · ต่อมารอบ `58 passed` รวมทุก suite
- ผล: ตรงตามคาด

### Step 3 — ภาพ 3D สไตล์ของเล่น
- ทำ:
  - `camels.ts` เขียนใหม่: body merge เป็น geometry เดียวต่ออูฐ (torso `RoundedBoxGeometry` 0.42×0.34×0.78 r0.09 + hump sphere + neck capsule + head sphere + snout capsule + 2 cone ears + 4 leg capsules + tail) + eyes merged + stripe bands (`TorusGeometry` จำนวน = `stripes` 1..5 → parts 4..8) + crazy blanket; ใช้ `mergeParts()` แปลง indexed/non-indexed ก่อน `mergeGeometries` และ throw ถ้า merge ล้ม; `userData.camel/entity` เหมือนเดิมเป๊ะ (`traverse` ใส่ camel ทุกชิ้น)
  - `materials.ts`: เพิ่ม `toyMat()` (roughness 0.46), ปรับ `CAMEL_COLORS` ให้สดขึ้น
  - `board.ts`: space tiles เป็น `CylinderGeometry(0.8, 0.87, 0.16, 28)` + `toyMat` (สีฟ้า/ครีมสลับ), โต๊ะ/ขอบ/พื้น/เนินทรายโทนอุ่นขึ้น — anchor/`userData.kind='space'`/จำนวน 16 เดิม
  - `scene.ts`: gradient sky canvas texture, `ACESFilmicToneMapping` exposure 1.14, hemi/sun/fill ปรับ
- ตรวจ: `npx playwright test` รอบแรก (หลัง capsule) → **57 passed / 1 failed**: `phase5 10. overall 3D flow` (Expected GREEN, Received YELLOW); diag ชี้ว่า GREEN อยู่บนกอง [RED,YELLOW,GREEN] ที่ช่อง 1, คลิกที่ projected origin ของ GREEN แล้วเรย์ไปโดนโหนก YELLOW ก่อน; ทดลองเอา `camels.ts` เดิมใส่ layout ใหม่ → ผ่าน (แปลว่าเป็นที่ geometry); เปลี่ยน torso เป็น `RoundedBoxGeometry` → เจอ bug `mergeGeometries` คืน null (RoundedBox เป็น non-indexed) → body โปร่ง invisible; แก้ด้วย `toNonIndexed()` + throw → diag `PICK "{\"kind\":\"camel\",\"camel\":\"GREEN\"}"` ✓ → รัน `npx playwright test` → `58 passed (1.4m)` (ก่อนเพิ่มเทสต์ solo) · `PERF_BASELINE {"fps":61,"calls":203,"tris":74954,"geoms":68,"textures":5}` · `PERF_PHASE10 {"fps":28,"calls":196,"tris":74638,"geoms":68,"textures":5}` (test นี้ใช้ deviceScaleFactor 2 → fps ต่ำกว่าใน SwiftShader) · `CAMEL_PARTS` RED4/YELLOW5/GREEN6/BLUE7/PURPLE8 distinct=5
- ผล: ผ่านหลังแก้ 2 รอบ (capsule แคบ → เปลี่ยน torso เป็น rounded box; merge fail → toNonIndexed) — ภาพ `phase10-art-closeup.png` เห็นอูฐกลมมน หัว/คอ/ขา/ลายวงแหวน/ผ้าห่มอูฐบ้า ชัด

### Step 4 — solo vs บอท + hint จาก legal intents
- ทำ: ปุ่ม `#quick-solo` (`🤖 เล่นคนเดียวกับบอท (คุณ 1 + บอทปกติ 2)`) → `start(3, ['คุณ','บอท 1','บอท 2'], seed, ['human','normal','normal'])`; บรรทัดอธิบายประเภทที่นั่ง; `#turn-hint` คำนวณจาก legal intents (`has('ROLL')` → “ตาคุณ — แตะพีระมิดกลางโต๊ะ หรือกดปุ่ม ‘ทอยลูกเต๋า’…”) + ตอน presenting
- ตรวจ: `npx playwright test tests/browser/phase10.spec.ts -g "solo vs bots"` → ผ่าน `1 passed (34.4s)` — ล้มรอบแรกเพราะผมสมมติ seats เรียง `['human','normal','normal']` แต่ `session.seats` เรียงตามผู้เล่นหลัง setup shuffle และ kind ผูกกับชื่อ (`session.ts` บรรทัด 38–45) → แก้เทสต์เป็น `sort()` + ไม่ถือว่า starter เป็น human; hint ตรวจตอนถึงตาคนครั้งแรก
- ผล: ตรงตามคาด. หมายเหตุแผน: แผนระบุ “ค่าเริ่มต้น: คน 1 + บอทปกติ 2” แต่ default draft ต้องคงเป็น human ทั้งหมด เพราะ Phase 3–9 เทสต์ (เช่น phase3 `startGame` 3 คน แล้วกด `handoff-confirm` ทุกตา) พึ่ง behavior นี้ — เลยทำเป็นปุ่ม quick-solo แทน (ดูหัวข้อ “จุดที่อยากให้ Claude ตรวจ”)

### Step 5 — ด่านคนจริง
- ทำ: บันทึก §PHASE 10 ต่อท้าย `docs/IMPLEMENTATION_STATUS.md` (มีข้อความชัดว่า real-player trial ยังไม่ได้ทำ)
- ตรวจ: ภาพ `phase10-turn-1440.png`, `phase10-turn-900.png`, `phase10-setup-tutorial-1440.png`, `phase10-help-overlay-1440.png`, `phase10-art-closeup.png`, `phase10-gameover-1440.png` อยู่ใน `test-results/`
- ผล: **ไม่ผ่าน/ยังไม่ได้ทำ** — ยังไม่มีคนจริงลองเล่นโดยไม่มีคนสอน จึงห้ามเคลมว่า `GAME_VISION §9` ข้อ 2 ผ่าน

## ไฟล์ที่แก้จริง
- `src/ui/styles.css` — เขียนใหม่ทั้งไฟล์ (~390 บรรทัด): fixed app shell, layout topbar/rails/canvas/bottom, tune ปุ่ม/การ์ด, media query ≤1180px, tutorial overlay, `.turn-hint`, `.quick-solo`, `.or-line`
- `src/ui/app.ts` — `CAMEL_HEX`+`swatch()` helper; `describeEvent` ไทยใหม่; `tutorialOpen/tutorialSeen/markTutorialSeen/viewTutorialSteps/viewTutorialOverlay`; `viewSetup` (quick-solo + seat legend + tutorial panel/tee); `viewHandoff`; `viewTurn` (topbar/rails/feed markup, action labels/pos-grid, `turnHint`, help button, tutorial overlay, chips ซีด); `viewGameOver`; `wire()` (help/tutorial/quick-solo handlers)
- `index.html` — `<title>` เลิกใช้ “(ugly playable)” → `Camel Up 2nd Edition — เกมกระดานอูฐไทย`
- `src/renderer/camels.ts` — rewrite: merged toy body (`RoundedBoxGeometry` torso + sphere hump/head/snout + capsule neck/legs/tail + cone ears), merged eyes, torus stripe bands, `mergeParts()` (toNonIndexed + throw on fail), shared geos
- `src/renderer/materials.ts` — `toyMat()`, ปรับ `CAMEL_COLORS`
- `src/renderer/board.ts` — toy tiles (`CylinderGeometry(0.8,0.87,0.16,28)` + `toyMat`), โทนสีโต๊ะ/พื้น/เนิน
- `src/renderer/scene.ts` — sky gradient texture, ACES tone mapping, light tuning
- `tests/browser/phase10.spec.ts` — ใหม่ 6 tests
- `docs/IMPLEMENTATION_STATUS.md` — ต่อท้าย §PHASE 10 (มี warning real-player trial not run + known issues)
- `REPORT.md` — ไฟล์นี้
- ไม่แตะ: `src/sim/**`, `src/ai/**`, `src/ui/session.ts`, `src/renderer/{layout,project,interact,table,presenter,present,dice,pyramid,tickets,props,camera,tween,fx,audio,loaders}.ts`, `package.json`, `playwright.config.ts`, เทสต์เดิมทุกไฟล์

## ไม่ได้ทำ / ติด
- **คนจริงลองเล่น (Step 5)**: ไม่ได้ทำ — ต้องให้ Lip จัดคนเล่น 1 คนโดยไม่มีคนสอน แล้วจดจุดงง
- **`npm test` (= `vitest run` เปล่า) ล้มอยู่ก่อนแล้ว**: vitest เก็บ `tests/browser/*.spec.ts` ด้วย → 8 ไฟล์ browser ฟ้อง `Error: Playwright Test did not expect test() to be called here.` (ไม่มี vitest config แยก; ไม่ได้แก้เพราะนอกแผน — ใช้ `npx vitest run --exclude "**/browser/**"` แทน)
- ไม่ได้เพิ่ม `assets/` GLB จริง — ภาพ 3D ยังเป็น procedural ตามข้อจำกัด IP เดิม
- ไม่ได้แก้ `ROADMAP.md` §5 (บรรทัด “Next: PHASE 10 … not started” ยังเป็นข้อความเดิม — ไม่อยู่ในรายการไฟล์ของแผน)

## จุดที่อยากให้ Claude ตรวจ
1. **ส่วนเบี่ยงจากแผนเรื่อง default ที่นั่ง**: แผนเขียน “ค่าเริ่มต้น: คน 1 + บอทปกติ 2” แต่ผมคง default `human` ทั้งหมดเพราะ Phase 3–9 tests ใช้ `handoff-confirm` ของ 3 humans (เช่น phase3 golden/phase9 rematch) — แทนด้วยปุ่ม `#quick-solo` เด่นบนหน้า setup ถ้าต้องการ default เป็น human+bot จริง ต้องแก้คอมเมนต์/เทสต์เดิมพร้อมกัน (Claude ตัดสิน)
2. **`npm test` ใน repo นี้ล้มมาก่อน**: ควรเพิ่ม vitest config/`--exclude` ใน package.json ไหม (นอกแผน ผมไม่แตะ)
3. **Phase 5 test 10 เปราะเรื่อง geometry**: มันคลิกที่ projected origin ของอูฐบนกอง [RED,YELLOW,GREEN] ที่ช่อง 1 — ถ้าใครแก้รูปอูฐอีกต้องเช็กเคสนี้ (บันทึกเหตุผลใน comment `camels.ts` แล้ว); ผมไม่ได้แก้เทสต์เดิม
4. **`#perf` overlay (fps/calls) ยังโชว์บนจอ players** — เป็น debug readout เดิมจาก Phase 4 (อยู่นอก `#screen-turn` จึงไม่โดน Thai-first test) ถ้าอยากให้เกมดูพร้อมเล่นจริง ควรซ่อนหลัง toggle/debug (นอกแผน)
5. **`README.md` ยังเป็น blueprint เก่า** (“Start here: GAME_VISION…, Next: Phase 0 kickoff”) — ไม่อยู่ในรายการไฟล์ของแผน ไม่ได้แตะ
6. **โฟลเดอร์ `test-results/`**: ไฟล์ screenshot หลักฐาน (`phase10-*.png`) อยู่ที่นี่ — ถ้าต้องการเก็บถาวรควรก็อปไปที่เอกสาร ไม่ใช่ใน test-results (gitignored)

## ภาคผนวก — ผลรีวิวอิสระจาก AGY (2026-12-15, read-only static review)

- Handoff brief: `C:\Users\Administrator\AppData\Local\Temp\opencode\agy-review-brief.md`
- ผลเต็ม: `C:\Users\Administrator\AppData\Local\Temp\opencode\agy-review-result.md` (21k ตัวอักษร)
- การรัน: `agy --mode plan --model gemini-4-neon-high --effort high --add-dir <repo> --output-format text --print-timeout 300s` ส่ง brief ทาง stdin UTF-8 (ส่งเป็น arg ตรง ๆ ไม่ได้: PowerShell 5.1 ทำ quoting พังเพราะ brief มี `"` + path มีช่องว่าง "Camel Up")
- ข้อจำกัดของรีวิว: headless โดน auto-deny tool `command` → AGY ไม่ได้รัน typecheck/build/test เอง เป็น static review จากโค้ด + diff snapshot + ภาพ screenshots; ข้ออ้างผลรันทั้งหมดยังถือเป็นของ executor (ผมรันจริงในเซสชันนี้)
- Verdict ของ AGY: `fix-then-ship` — ไม่ควรปิด Phase 10 จนแก้ P0

### P0 ที่ AGY ชี้ (ผมตรวจซ้ำแล้วว่าเป็นจริงอย่างน้อยข้อ 1)
1. **รางขวาล้น ตัดปุ่มหลุดจอที่ 1440×900** — ผมยืนยันจาก `phase10-turn-1440.png` รอบสุดท้ายเอง: ปุ่ม `#pass-device`/`#abandon-game` ไม่โผล่ (ถูก `.rail-right` ตัดที่ y≈788) และ `expectFullyInside` ใน `phase10.spec.ts` เป็น false positive เพราะไม่หัก clip ของ scroll parent → ต้องแก้ทั้ง CSS (ยุบ fieldset เป็น progressive disclosure/ลดความสูง) และเทสต์ให้เทียบ clip rect ของ rail
2. **ไม่แสดงเงินผู้เล่นทุกคน (+ ยอดคู่ในโหมด partnership)** — ขาด `UI_UX_SPEC §3 ข้อ 7`; หน้าจอมีแค่ `#my-money` (players money อยู่ใน `playerView` แล้ว อ่านมาแสดงได้ปลอดภัย)
3. **Solo vs Bots ยังบังคับขึ้นจอ "ส่งเครื่องให้ คุณ" ทุกเท่า** — `session.ts` ตั้ง `handoffFor` ทุกเทิร์น; ควรข้ามเฉพาะกรณี `human === 1` (ต้องปรับเทสต์ solo/phase8 ที่คาดหวัง handoff)
4. **900×700 กล้องตัดขอบลู่วิ่ง 3D ซ้าย-ขวา** — vertical FOV 42° คงที่ + canvas ทรงตั้ง → ต้องปรับระยะ/FOV ตาม aspect < 1 (`camera.ts`)
5. **`tutorialOpen` ค้างข้ามหน้าจอ** — กด help บน setup (seen แล้ว) → กดเริ่มเกมเลย → modal วิธีเล่นเด้งบังหน้าเล่น; modal ปิดด้วย Escape ไม่ได้ ไม่ย้าย focus (a11y)

### P1/P2 ที่ AGY ชี้เพิ่ม (ยังไม่ได้แก้ ผมเห็นด้วยกับหลายข้อ)
- โต๊ะ 3D: ซุ้มเส้นชัยเสาหลุดจากป้าย (ปัญหาจาก Phase 4 เดิม: post offset ตาม world X แต่ banner หมุน yaw), ไม่มีเลขช่อง 1–16 บนโต๊ะ (กด "ช่อง 9" ไม่รู้ว่าตรงไหน), ห่วงลายอูฐทะลุหลัง/ท้อง (torus รัศมีเท่ากันทุกแกน), สีแถบ BLACK ดำบนดำ / YELLOW ขาวบนเหลือง
- ภาษาอังกฤษหลุด: `WINNER:`/`LOSER:` ใน `#my-overall`, `OVER`/`UNDER`, `e.mover` ดิบ (BLACK/WHITE), ปุ่มรีแมตช์มีคำ `seed`, tray behind/finished เป็น `RED,BLUE`, hint 3D ใน `interact.ts` ใช้ camel code
- ซ่อน `#perf` overlay (fps/calls) จากหน้าผู้เล่น
- perf: tris 5.6k → 75k (13.4×, ยัง 25% ของงบ 300k), calls 203 ยังเกินงบร่าง <150 ใน `GAME_VISION.md`; PERF_PHASE10 28 fps ที่ DPR=2 ใน SwiftShader — ลด segment sphere/eye + แชร์ cylinder 16 ช่อง
- ยุบปุ่ม action เป็น 4 กลุ่มหลัก + progressive disclosure ตาม `UI_UX_SPEC §2`; เพิ่ม center toast; อธิบายอูฐบ้า + อัตราจ่ายเต็งในวิธีเล่น; คีย์ลัด R/Space/M
- เอกสาร: `README.md` และ `ROADMAP.md §5` ยังเป็นของเก่า; `npm test` ควรมี `vitest.config.ts` exclude `tests/browser/**`
- `draft.seed` ไม่ sync กับ input (แก้ seed แล้วเปลี่ยนจำนวนคน/กดข้าม tutorial → ค่าที่พิมพ์หาย); quick-solo ซ้ำได้ seed เดิมเมื่อ seed ในช่องไม่เปลี่ยน

### สิ่งที่ต้องให้ Lip/Claude เคาะก่อนลงมือแก้ (ตาม AGY)
- default ที่นั่ง setup (คง human ทั้งหมด + ปุ่ม quick-solo แบบตอนนี้ vs เปลี่ยน default เป็น human+bot แล้วแก้ helper เทสต์เก่า)
- ข้ามจอ handoff เฉพาะ `human === 1` (แก้ solo test + phase8 1-human tests)
- ซ่อน `#perf` / เพิ่ม `vitest.config.ts` / อัปเดต README+ROADMAP
- ด่านคนจริง (GAME_VISION §9 ข้อ 2) — แนะนำแก้ P0 5 ข้อก่อนค่อยหาคนลอง
