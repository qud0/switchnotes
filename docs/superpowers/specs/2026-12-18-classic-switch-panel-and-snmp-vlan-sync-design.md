# Classic Switch Panel & SNMP VLAN Sync — Design

Date: 2026-12-18
Status: Draft (awaiting approval)
Scope: Local only (no production deploy / no push)

## Intent & Why

The current switch faceplate looks cluttered, glossy, and hard to read: heavy gradients, colored glowing borders, pulsing animations, two rows of bright pill buttons, and tiny 7–9 px port labels. Newly added switches also appear to have "all buttons glowing" because chassis LEDs (`PWR`, `SYS`, `SPEED`) are hardcoded green, PoE LEDs pulse unconditionally whenever `port.poe` is true, and unreachable switches fall back to simulated link-up/traffic data.

At the same time, SNMP polling does not read VLAN configuration, forcing manual entry of VLAN names, PVIDs, tagged/untagged membership, and access/trunk modes. Even basic `IF-MIB` polling currently fetches only `ifDescr` and fabricates random counters/up status.

## Goals

1. Make the default switch panel look like a clean, flat, matte classic 19" 1U hardware switch (odd ports top, even ports bottom, clear port blocks, crisp contrast, readable labels).
2. Fix the "all buttons glowing" bug: chassis and port LEDs reflect real polled state only; unpolled/offline switches stay dark/neutral with no fake simulation fallback in default mode.
3. Reduce toolbar noise to a single clean primary row with secondary tools tucked into an "Инструменты" dropdown.
4. Poll real `IF-MIB` port state/speed/alias/counters and `Q-BRIDGE-MIB` VLAN configuration via SNMP, and let the user preview and apply discovered VLANs and port configs to the switch card.

## Non-Goals

- Vendor-specific SSH CLI config parsers (MikroTik/SNR/Cisco/Eltex) — deferred unless a real device lacks `Q-BRIDGE-MIB` support.
- Removing existing advanced features (DDM, Troubleshooter, Web-SSH, Backups, Time Machine, Heatmaps) — keep them accessible via the "Инструменты" menu.
- Deploying to production server.

## Anti-Goals

- Never fabricate link-up status, traffic counters, or PoE draw for an unpolled or unreachable switch unless the user explicitly sets `snmpMode = 'simulation'`.
- Never silently overwrite manually edited switch/port fields without a preview and explicit user confirmation.

## Approaches Considered

1. **Option 1 — Strict Classic + SNMP `Q-BRIDGE-MIB` Sync (Chosen)**
   - Redesign default `classic` faceplate to flat matte 1U hardware style, fix glowing LEDs and toolbar clutter, fix `IF-MIB` polling, add `Q-BRIDGE-MIB` VLAN sync with preview/apply modal.
   - Trade-off: Works broadly across managed switches with minimal risk and fast delivery; devices with restricted/missing `Q-BRIDGE-MIB` won't expose every vendor-specific detail.
2. **Option 2 — Classic + Summary Strip + Hybrid SNMP + SSH Parsers**
   - Same visual redesign plus vendor-specific SSH parsers and VLAN matrix view.
   - Trade-off: Better coverage for devices without SNMP, but substantially more code and vendor-specific parsing complexity.
3. **Option 3 — Visual Cleanup Only (No New Polling)**
   - Fix faceplate look and glowing bugs only.
   - Trade-off: Fastest, but does not solve manual VLAN entry.

## Detailed Design

### 1. Classic Faceplate & Port Visual Redesign

- **Default theme (`SwitchFaceplate.jsx`):**
  - Default `faceplateTheme` to `'classic'`. Keep `'vendor'`, `'noc'`, `'neon'` selectable inside "Инструменты" (so power users don't lose them, but nobody lands in neon/glow by default).
  - Redesign `classic` chassis to flat matte metal (dark mode: `#1e232b` / `#161a20` with crisp `1px` borders; light mode: `#e5e7eb` / `#f3f4f6` with crisp `#9ca3af` / `#cbd5e1` borders). No heavy gradients, no outer colored glows, no rounded-xl "toy" bays — use clean rectangular `rounded-sm`/`rounded-md` hardware bays.
  - Keep standard 19" layout: left rack ear, brand/model/IP/LED block, grouped copper RJ-45 bays (odd top, even bottom, `4`/`8`/`12` per block as configured), right SFP/SFP+ cage bay, right rack ear.
  - Slightly increase port readability (`w-12` / `h-20` or crisp flex sizing) and raise label floor to `10px`–`11px` for port number and `9px` for PVID/Trunk badge.
- **Toolbar declutter (`SwitchFaceplate.jsx`):**
  - Primary row: `Опросить` (live SNMP poll), `Синхр. VLAN` (opens SNMP VLAN sync preview modal), `Панель / Таблица` toggle, `Подсветить VLAN` compact select, `Мульти-выбор`, `Параметры`, and `Инструменты ▾` dropdown (Live MAC, Web-SSH, SFP DDM, Траблшутер, CLI Конфиг, Бэкапы & Diff, Теплокарты, Темы, Шрифт, Спайклайны, Кабель-теги, Авто-опрос 5с, Time Machine).
- **Compact status bar under chassis:**
  - Single-line factual readout: `Статус` (`Онлайн` / `Офлайн` / `Не опрошен`), `Время опроса`, `Порты UP/всего`, `Access / Trunk`, `VLAN`, `PoE` (only if switch has PoE), `Uptime` (when polled).

### 2. Fixing "All Buttons Glowing"

- **Chassis LEDs (`SwitchFaceplate.jsx`):**
  - `PWR`: green only when `telemetry?.online === true`; red when polled and failed; muted grey when never polled. No `shadow-[0_0_8px_...]`.
  - `SYS`: green when `telemetry?.online === true`; muted grey otherwise.
  - `SPEED`: solid muted indicator matching active 1G/10G presence from live telemetry (not always glowing green).
  - `PoE`: amber only when real PoE consumption > 0 (or configured PoE ports with active link).
- **Port LEDs & frames (`PortItem.jsx`):**
  - Remove `shadow-[0_0_...]`, `animate-pulse` on PoE LED, `animate-ping` on normal ports, and gold-pin glow in `classic` theme.
  - Link LED: solid emerald/amber/slate flat dot based on `operStatus` (`up` / `down` / unknown). Only show link-up when `liveTelemetry?.operStatus === 'up'`; when never polled, show neutral unpolled state (unless `snmpMode === 'simulation'`).
  - PoE LED: flat amber/blue dot only when `port.poe` AND real power/link is present (do not default `poeWatts` to `15.4` for LED glow).
  - VLAN highlight: crisp solid border ring (`ring-2 ring-amber-500`) without `animate-pulse`.
  - Normal port frame in `classic`: neutral metallic border with subtle thin top/bottom VLAN color bar (not full translucent colored glow boxes).

### 3. Fixing SNMP `IF-MIB` & Adding `Q-BRIDGE-MIB` VLAN Sync

- **Fix `IF-MIB` polling (`server/snmpPoller.js`):**
  - Replace single-column `session.table(OIDS.ifDescr, ...)` with multi-column `session.tableColumns(...)` (or parallel `session.subtree` calls) fetching: `ifDescr`, `ifOperStatus`, `ifHighSpeed`, `ifAlias`, `ifHCInOctets`, `ifHCOutOctets`, `ifInErrors`, `ifOutErrors`, `ifInDiscards`, `ifOutDiscards`, `ifType`.
  - Match SNMP rows accurately via `ifIndex` (or numeric suffix / `ifDescr` fallback) rather than blindly `idx + 1`.
  - Remove random fallback octets/CPU/temperature in live SNMP polls; return `null`/real `0` when a column is unavailable.
  - Do **not** fall back to simulated link-up/traffic in `auto` mode for unreachable switches when the UI requests real status: return `online: false, source: 'offline'` with empty/null port states (simulation remains available only when `switchData.snmpMode === 'simulation'`).
- **Add `Q-BRIDGE-MIB` VLAN discovery (`server/snmpPoller.js`):**
  - Export `pollSwitchVlanConfig(switchData)` that queries:
    - `dot1dBasePortIfIndex` (`1.3.6.1.2.1.17.1.4.1.2`) — maps bridge port → `ifIndex`
    - `dot1qPvid` (`1.3.6.1.2.1.17.7.1.4.5.1.1`) — native/untagged PVID per bridge port
    - `dot1qVlanStaticName` (`1.3.6.1.2.1.17.7.1.4.3.1.1`) — VLAN names
    - `dot1qVlanStaticEgressPorts` (`1.3.6.1.2.1.17.7.1.4.3.1.2`) — egress member bitmask (fallback: `dot1qVlanCurrentEgressPorts` `1.3.6.1.2.1.17.7.1.4.2.1.4`)
    - `dot1qVlanStaticUntaggedPorts` (`1.3.6.1.2.1.17.7.1.4.3.1.4`) — untagged member bitmask (fallback: `dot1qVlanCurrentUntaggedPorts` `1.3.6.1.2.1.17.7.1.4.2.1.5`)
  - Export pure helper `parsePortListBitmask(buffer)` (RFC 2674: octet 0 bit 7 = port 1, bit 6 = port 2, ..., bit 0 = port 8).
  - For each port, compute:
    - `pvid` (from `dot1qPvid`, or first untagged VLAN if absent)
    - `untaggedVlans`
    - `taggedVlans` = egress VLANs minus untagged VLANs
    - `mode`: `'trunk'` if `taggedVlans.length > 0`, else `'access'`
    - `name` / `description` (from `ifDescr` / `ifAlias`), `speed`, `operStatus`
  - If `snmpMode === 'simulation'`, generate deterministic simulated VLAN snapshot matching current switch config with a clear `source: 'simulation'` label so local testing without hardware still works.
- **API endpoints (`server/index.js`, `src/api.js`):**
  - `POST /api/switches/:id/snmp-sync/preview` — polls switch (`IF-MIB` + `Q-BRIDGE-MIB`), compares against stored switch/VLANs, returns:
    - `online`, `source`, `sysName`, `sysDescr`, `uptime`, `warnings`
    - `vlans`: list of `{ id, name, exists, changed }`
    - `ports`: list of `{ portId, number, current, discovered, hasChanges, changedFields }`
  - `POST /api/switches/:id/snmp-sync/apply` (role `engineer`) — accepts `{ vlanIds, portNumbers, portsData, vlansData }`, creates/updates selected VLANs and updates selected ports in `storage`, logs an audit entry, returns updated switch & VLANs.
- **Sync Preview Modal (`src/components/SnmpSyncModal.jsx`):**
  - Clean modal opened by `Синхр. VLAN` button.
  - Shows poll status/warnings, discovered VLANs with checkboxes (pre-checked for new VLANs), and a diff table of ports showing `Текущее` → `С коммутатора` (PVID, Tagged VLANs, Режим, Описание, Скорость/Линк) with "Только изменённые" filter and checkboxes.
  - "Применить выбранное" button saves changes and reloads switch data.

## Left to the Builder

- Exact Tailwind shade tokens for light/dark classic metallic chassis.
- Exact grouping inside the "Инструменты" dropdown menu.
- Unit tests using Node's built-in test runner (`node --test`) for `parsePortListBitmask`, `derivePortVlanConfig`, and diff computation.
