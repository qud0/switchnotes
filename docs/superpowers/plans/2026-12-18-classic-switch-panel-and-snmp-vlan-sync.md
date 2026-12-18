# Classic Switch Panel & SNMP VLAN Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the default switch panel to a flat matte classic 19" 1U hardware look without glowing/pulsing artifacts, fix `IF-MIB` SNMP polling, and add `Q-BRIDGE-MIB` VLAN discovery with preview/apply sync.

**Architecture:** Fix `server/snmpPoller.js` to fetch real multi-column `IF-MIB` data and add pure RFC 2674 `PortList` / `Q-BRIDGE-MIB` VLAN parsers plus `pollSwitchVlanConfig` and diff builders. Expose `/api/switches/:id/snmp-sync/preview` and `/api/switches/:id/snmp-sync/apply` in `server/index.js` and `src/api.js`. Update `PortItem.jsx` and `SwitchFaceplate.jsx` for the flat classic chassis, honest LED state, and streamlined single-row toolbar with an "Инструменты" dropdown, plus add `src/components/SnmpSyncModal.jsx`.

**Tech Stack:** Node.js (ESM), Express 4, `net-snmp` 3.29, `node:test`, React 19, Vite 6, Tailwind CSS 4, `lucide-react`.

**Spec:** `docs/superpowers/specs/2026-12-18-classic-switch-panel-and-snmp-vlan-sync-design.md`

## Global Constraints

- Local workspace only (`c:\devs\switchnotes`); no deploy or push to production server.
- Never fabricate link-up status, traffic counters, or PoE draw for unpolled or unreachable switches unless `switchData.snmpMode === 'simulation'`.
- Keep existing `test/snmpTelemetry.test.js` passing (including `generateFallbackTelemetry`).
- Never silently overwrite manually edited switch/port fields without preview and explicit user confirmation.
- Keep existing advanced tools accessible inside the "Инструменты" dropdown.

## Review Focus

- `parsePortListBitmask` must treat octet 0 bit 7 (0x80) as port 1, octet 0 bit 0 (0x01) as port 8, octet 1 bit 7 as port 9, and safely handle empty/null buffers.
- `Q-BRIDGE-MIB` `dot1qVlanCurrent*` OID keys use `<timeMark>.<vlanId>` while `dot1qVlanStatic*` keys use `<vlanId>`; extractor must handle both.
- Unreachable switch in default (`auto`) SNMP mode must return `online: false, source: 'offline'` with no fabricated link-up ports or traffic.
- Ports on a never-polled switch must render neutral dark/muted LEDs (no green PWR/SYS/SPEED, no pulsing blue PoE LED).
- Applying SNMP sync must preserve unrelated port fields (`linkedSwitchId`, `linkedPortId`, `cableTag`, `notes`, `poe`) and only update selected VLANs/ports.

---

### Task 1: Fix `IF-MIB` polling and add `Q-BRIDGE-MIB` VLAN discovery & diff helpers

**Files:**
- Modify: `server/snmpPoller.js`
- Create: `test/snmpVlanSync.test.js`

**Interfaces:**
- Produces in `server/snmpPoller.js`:
  - `OIDS` extended with `dot1dBasePortIfIndex`, `dot1qVlanStaticName`, `dot1qVlanStaticEgressPorts`, `dot1qVlanStaticUntaggedPorts`, `dot1qVlanCurrentEgressPorts`, `dot1qVlanCurrentUntaggedPorts`, `dot1qPvid`.
  - `parsePortListBitmask(val) -> number[]` (1-based bridge port numbers).
  - `extractVlanIdFromKey(oidSuffix, isCurrentTable = false) -> number | null`.
  - `derivePortVlanConfig({ switchPorts, ifRows, bridgePortToIfIndex, pvidByBridgePort, vlansById }) -> { vlans, ports }`.
  - `buildSnmpSyncDiff({ switchData, existingVlans, discovered }) -> { vlans, ports, summary }`.
  - `pollSwitchVlanConfig(switchData) -> Promise<{ success, online, source, sysName, sysDescr, uptime, warnings, error?, vlans, ports }>`.
  - Updated `pollSwitchTelemetry(switchData)`: uses `session.tableColumns` for real `IF-MIB` columns, removes random octets/CPU/temp in live mode, and returns `online: false, source: 'offline'` (no simulated ports) when unreachable in `auto` mode.

- [ ] **Step 1: Write failing tests in `test/snmpVlanSync.test.js`** for `parsePortListBitmask`, `extractVlanIdFromKey`, `derivePortVlanConfig`, `buildSnmpSyncDiff`, and `pollSwitchTelemetry` offline behavior.
- [ ] **Step 2: Run `node --test test/snmpVlanSync.test.js`** and verify failure.
- [ ] **Step 3: Implement the changes in `server/snmpPoller.js`.**
- [ ] **Step 4: Run `node --test test/snmpTelemetry.test.js test/snmpVlanSync.test.js`** and verify all pass.

---

### Task 2: Add SNMP sync preview & apply API endpoints

**Files:**
- Modify: `server/index.js`
- Modify: `src/api.js`

**Interfaces:**
- Consumes: `pollSwitchVlanConfig`, `buildSnmpSyncDiff` from `server/snmpPoller.js`; `storage.getSwitchById`, `storage.updateSwitch`, `storage.getVlans`, `storage.createVlan`, `storage.updateVlan`, `storage.addLog` from `server/storage.js`.
- Produces:
  - `POST /api/switches/:id/snmp-sync/preview` -> `{ success, online, source, sysName, sysDescr, uptime, warnings, error?, vlans, ports, summary }`.
  - `POST /api/switches/:id/snmp-sync/apply` (role `engineer`) accepting `{ vlanIds, portNumbers, vlansData, portsData }` -> `{ success, updatedVlans, updatedPorts, switch }`.
  - `api.previewSnmpSync(switchId)` and `api.applySnmpSync(switchId, payload)` in `src/api.js`.

- [ ] **Step 1: Add the two endpoints in `server/index.js`** preserving unrelated port fields (`linkedSwitchId`, `linkedPortId`, `cableTag`, `notes`, `poe`, `poeWatts`).
- [ ] **Step 2: Add `previewSnmpSync` and `applySnmpSync` in `src/api.js`.**

---

### Task 3: Build `SnmpSyncModal.jsx`

**Files:**
- Create: `src/components/SnmpSyncModal.jsx`

**Interfaces:**
- Props: `{ isOpen, switchData, onClose, onApplied, theme = 'dark' }`.
- Uses: `api.previewSnmpSync`, `api.applySnmpSync`.

- [ ] **Step 1: Create `src/components/SnmpSyncModal.jsx`** with:
  - Auto-poll on open + "Повторить опрос" button.
  - Honest status banner (online / offline / simulation / warnings / error).
  - Discovered VLAN list with checkboxes (pre-checked for new/changed VLANs).
  - Port diff table (`Порт`, `Текущее`, `С коммутатора`, `Режим`, `Статус`, `Описание`) with "Только изменённые" toggle and checkboxes.
  - "Применить выбранное" button that calls `applySnmpSync` and triggers `onApplied`.

---

### Task 4: Redesign `PortItem.jsx` & `SwitchFaceplate.jsx` to classic flat 1U hardware look

**Files:**
- Modify: `src/components/PortItem.jsx`
- Modify: `src/components/SwitchFaceplate.jsx`

- [ ] **Step 1: Update `PortItem.jsx`**:
  - In `classic` theme: flat matte rectangular port housing, crisp `1px` border, subtle thin VLAN top color bar, readable port number (`10–11px`) and badge (`9px`).
  - Remove `animate-pulse` on PoE LED, `animate-ping` on normal ports, default `15.4W` glow, and `shadow-[0_0_...]` glows in `classic` theme.
  - Unpolled ports (`liveTelemetry === null`): neutral muted LEDs (no fake link-up).
  - VLAN highlight: crisp `ring-2 ring-amber-500` without `animate-pulse`.
- [ ] **Step 2: Update `SwitchFaceplate.jsx`**:
  - Default `faceplateTheme` to `'classic'` (without overriding an explicit saved non-noc theme).
  - Redesign `classic` chassis styles to flat matte 1U rack hardware (no gradients, no outer shadows/glows, crisp `rounded-sm`/`rounded-md` port bays).
  - Honest chassis LEDs (`PWR`, `SYS`, `SPEED`, `PoE`): reflect `telemetry?.online` and real port metrics only; muted grey when never polled.
  - Streamline toolbar to a single clean primary row: `Опросить`, `Синхр. VLAN`, `Панель / Таблица`, `Подсветить VLAN`, `Мульти-выбор`, `Параметры`, and `Инструменты ▾` dropdown holding all secondary tools (Live MAC, Web-SSH, SFP DDM, Траблшутер, CLI Конфиг, Бэкапы & Diff, Теплокарты, Темы, Шрифт, Спарклайны, Кабель-теги, Авто-опрос 5с, Time Machine).
  - Add compact factual status strip below chassis (status, last poll time, ports UP/total, Access/Trunk, VLAN count, PoE if applicable, uptime).
  - Wire `SnmpSyncModal` open/close and `onReloadData` after apply.

---

### Task 5: Verify tests and production build

- [ ] **Step 1: Run `node --test test/snmpTelemetry.test.js test/snmpVlanSync.test.js`**
- [ ] **Step 2: Run `npm run build`** and verify clean Vite build with no errors.
- [ ] **Step 3: Summarize changes and verification results** (local only, nothing pushed/deployed).
