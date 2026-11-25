# Router-on-a-Stick & AI Opponent Duel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement an interactive "AI Opponent Duel" (Дуэль с ИИ-вредителем) mode in the Network Lab Simulator based on realistic L2 Switching and Router-on-a-Stick (802.1Q subinterfaces, trunk pruning, gateway configurations) with 4 progressive sabotage rounds and an automated scoring engine.

**Architecture:** Pure client-side simulation engine in `src/utils/networkSimulatorEngine.js` extended with subinterface 802.1Q encapsulation, admin state, and 4 duel incident validators; Node test suite in `test/networkSimulatorEngine.test.js`; interactive Router Subinterface Inspector drawer and AI Opponent HUD in `src/components/NetworkLabView.jsx`.

**Tech Stack:** React 18, Tailwind CSS, Lucide icons, Node.js native test runner (`node --test`).

**Spec:** [file:///C:/Users/qu/.gemini/antigravity/brain/0ba204b6-41ac-4796-ad9f-7b087f3aedad/network_lab_roas_ai_design.md](file:///C:/Users/qu/.gemini/antigravity/brain/0ba204b6-41ac-4796-ad9f-7b087f3aedad/network_lab_roas_ai_design.md)

## Global Constraints
- Strictly avoid heavy enterprise/carrier protocols (NO RIP, NO OSPF, NO BGP, NO MPLS, NO SFP optics).
- Real-world L2/L3 focus: 802.1Q VLANs, Access/Trunk ports, subinterfaces (`eth0.10`, `eth0.20`), default gateways.
- All 4 duel scenarios must be completely cloneable and resettable without page reload.
- All user-facing UI labels, bot taunts, and feedback in Russian.
- Zero regressions in existing Training (`training`) and Exam (`exam`) lab modes.

## Review Focus
1. Subinterface dot1q encapsulation mismatch (e.g. tag 99 instead of 10) must drop the packet with explicit educational error.
2. Subinterface with `adminStatus: 'down'` must drop incoming and outgoing routed packets.
3. Trunk port with pruned VLAN (missing from `allowedVlans`) must block traffic to the router subinterface.
4. Completing all 4 rounds must calculate the final score and trigger the Cyber Defense Master victory modal.
5. Router Inspector must allow real-time editing of subinterface VLAN ID, IP/Mask, and admin UP/DOWN toggle.

---

### Task 1: Router Subinterface 802.1Q Engine & Tests (`src/utils/networkSimulatorEngine.js`)

**Files:**
- Modify: `src/utils/networkSimulatorEngine.js`
- Modify: `test/networkSimulatorEngine.test.js`

**Interfaces:**
- Consumes: `createLabNode`, `simulatePing`, `createLabLink`
- Produces: Router subinterfaces with `adminStatus` ('up' | 'down'), `physicalPort`, `vlanId`, `ip`, `mask`; enhanced `simulatePing` checking subinterface encapsulation and admin status.

- [ ] **Step 1.1: Write failing unit tests for Router-on-a-Stick subinterface logic**
  Add tests in `test/networkSimulatorEngine.test.js`:
  - `simulatePing drops packet when router subinterface is admin down`.
  - `simulatePing drops packet when router subinterface 802.1Q vlanId does not match incoming frame tag`.
  - `simulatePing succeeds between VLAN 10 and VLAN 20 through router subinterfaces eth0.10 and eth0.20`.
- [ ] **Step 1.2: Run test suite to verify tests fail**
  Run: `node --test test/networkSimulatorEngine.test.js`
- [ ] **Step 1.3: Implement Subinterface 802.1Q & Admin Status support in `src/utils/networkSimulatorEngine.js`**
  - Update `createLabNode` for type `'router'`: ensure each interface has default `adminStatus = 'up'`, `physicalPort = 'eth0'`, and `vlanId`.
  - In `simulatePing`, when traversing from Switch to Router:
    - Match subinterface by incoming VLAN tag: `interface.vlanId === currentVlan` and `interface.physicalPort === peerPortId`.
    - If no interface matches the VLAN tag: drop packet with `errorReason: 'No subinterface with 802.1Q tag <vlan>'`.
    - If interface found but `adminStatus === 'down'`: drop packet with `errorReason: 'Subinterface <name> is Administratively Down'`.
    - Route packet to destination subnet by finding egress subinterface: check its `adminStatus` and set `nextVlan = egressSubif.vlanId`.
- [ ] **Step 1.4: Run test suite to verify tests pass**
  Run: `node --test test/networkSimulatorEngine.test.js`

---

### Task 2: AI Duel Rounds Catalog, Verification & Scoring Engine (`src/utils/networkSimulatorEngine.js`)

**Files:**
- Modify: `src/utils/networkSimulatorEngine.js`
- Modify: `test/networkSimulatorEngine.test.js`

**Interfaces:**
- Produces:
  - `AI_DUEL_ROUNDS`: Array of 4 round definitions with initialNodes, initialLinks, botTaunt, botDefeatedTaunt, hints.
  - `generateAiDuelRound(roundIndex)`: Returns fresh clone of round topology.
  - `verifyAiDuelSolution(roundIndex, { nodes, links })`: Evaluates solution, returns `{ solved, checks, feedback }`.
  - `calculateAiDuelScore({ roundsCompleted, timeSpentSeconds, hintsUsed })`: Calculates score 0..400.

- [ ] **Step 2.1: Write failing unit tests for AI Duel catalog and verification**
  Add tests in `test/networkSimulatorEngine.test.js`:
  - Test that all 4 rounds have failing initial state.
  - Test that fixing trunk allowed VLANs solves Round 1 (`duel-1-trunk`).
  - Test that fixing subinterface 802.1Q tag solves Round 2 (`duel-2-encap`).
  - Test that bringing subinterface admin UP and restoring IP solves Round 3 (`duel-3-admin-ip`).
  - Test that reconnecting physical cable solves Round 4 (`duel-4-cable`).
  - Test that `calculateAiDuelScore` computes correct ratings and scores.
- [ ] **Step 2.2: Run tests to verify failures**
  Run: `node --test test/networkSimulatorEngine.test.js`
- [ ] **Step 2.3: Implement `AI_DUEL_ROUNDS`, `generateAiDuelRound`, `verifyAiDuelSolution`, `calculateAiDuelScore` in `src/utils/networkSimulatorEngine.js`**
  - Implement 4 scenarios:
    1. `duel-1-trunk`: SW trunk port 8 missing VLAN 20 from allowedVlans.
    2. `duel-2-encap`: Router `eth0.10` has wrong tag `vlanId: 99`.
    3. `duel-3-admin-ip`: Router `eth0.20` has `adminStatus: 'down'` and IP `192.168.20.254`.
    4. `duel-4-cable`: Trunk cable `lnk-router` between switch port 8 and router `eth0` is missing/severed.
  - Implement `verifyAiDuelSolution` checking ping and configuration integrity.
  - Implement `calculateAiDuelScore` with speed bonuses and hint penalties.
- [ ] **Step 2.4: Run tests to verify all tests pass**
  Run: `node --test test/networkSimulatorEngine.test.js`

---

### Task 3: Router Subinterface Inspector Drawer (`src/components/NetworkLabView.jsx`)

**Files:**
- Modify: `src/components/NetworkLabView.jsx`

**Interfaces:**
- Consumes: Node selection `selectedNode.type === 'router'`
- Produces: Visual subinterface configuration UI (VLAN ID dot1q tag, IP/mask, UP/DOWN admin toggle, Add/Delete subinterface).

- [ ] **Step 3.1: Add Subinterface Editor in Node Inspector**
  - In `renderNodeInspector`, when `selectedNode.type === 'router'`:
    - Display header with physical port `eth0` (1G Router-on-a-Stick trunk port).
    - List subinterfaces with badge (e.g. `eth0.10`, `eth0.20`).
    - Provide input for 802.1Q VLAN Tag (`vlanId`).
    - Provide input for Gateway IP & Subnet Mask.
    - Provide toggle for Admin Status (`ВКЛ (UP)` / `ВЫКЛ (DOWN)`).
    - Add button `+ Добавить субинтерфейс` and delete button.
  - Ensure edits immediately update state and trigger live topology update.

---

### Task 4: AI Opponent Duel HUD, Round Flow & Victory Modal (`src/components/NetworkLabView.jsx`)

**Files:**
- Modify: `src/components/NetworkLabView.jsx`

**Interfaces:**
- Consumes: `AI_DUEL_ROUNDS`, `generateAiDuelRound`, `verifyAiDuelSolution`, `calculateAiDuelScore`
- Produces: AI Duel mode tab, Opponent HUD bar, round progression, taunt stream, victory dialog.

- [ ] **Step 4.1: Add Mode Switcher & Duel State**
  - Add fourth mode button in top bar: `🔥 Дуэль с ИИ` (`labMode === 'ai_duel'`).
  - Add states: `duelRoundIndex` (0..3), `duelBotMood` ('taunting' | 'nervous' | 'defeated'), `duelScore` (0..400), `duelTimerSeconds`, `duelHintsUsed`, `showDuelVictoryModal`.
  - When switching to `ai_duel`, automatically load Round 1 (`generateAiDuelRound(0)`).
- [ ] **Step 4.2: Build AI Opponent HUD Bar**
  - Prominent bar above canvas:
    - Bot Avatar with glowing red/purple eye animation (`Flame` / `ShieldAlert` / `Bot`).
    - Bot Tag: **«Кибер-Вредитель v2.4»** and mood status.
    - Bot Speech Bubble: shows live taunt/symptom for current round.
    - Round Progress tracker: `Раунд 1/4`, `2/4`, `3/4`, `4/4`.
    - Timer badge and current defense points.
    - Action buttons:
      - `⚔️ Отразить атаку` (runs `verifyAiDuelSolution`).
      - `💡 Подсказка` (reveals step hints with minor penalty).
      - `🔄 Перезапустить раунд`.
- [ ] **Step 4.3: Round Progression & Victory Modal**
  - When `verifyAiDuelSolution` passes:
    - Play success toast, bot mood changes to 'defeated' with comical despair taunt.
    - If more rounds remain: show button `Следующий раунд ➔` or advance with celebratory notification.
    - If round 4 complete: calculate final score and open `CyberDefenseVictoryModal` displaying total points, time taken, and "Медаль Мастера Router-on-a-Stick".

---

### Task 5: End-to-End Verification, Automated Tests & Visual Polish

**Files:**
- Test: `test/networkSimulatorEngine.test.js`
- Test: Full project test suite (`node --test`)

- [ ] **Step 5.1: Run full test suite**
  Run: `npm test` or `node --test`
  Expected: All 143+ tests pass with 0 failures.
- [ ] **Step 5.2: Verify production build**
  Run: `npm run build`
  Expected: Clean build without syntax or bundling errors.
- [ ] **Step 5.3: Visual audit with browser subagent**
  - Navigate to `http://localhost:5173/` in the browser.
  - Open `Лаборатория` -> Switch to `🔥 Дуэль с ИИ`.
  - Verify HUD renders with bot avatar, round 1 taunt, canvas nodes.
  - Select `R-Gateway`, verify Subinterface Inspector renders with `eth0.10` and `eth0.20`.
  - Solve round 1 (fix trunk allowed vlans) and click `Отразить атаку`.
  - Verify victory feedback and progression.
- [ ] **Step 5.4: Git commit and documentation**
  Commit all changes with clear descriptive message.
