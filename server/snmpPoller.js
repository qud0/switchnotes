import snmp from 'net-snmp';
import { pingHost } from './diagnostics.js';

// Cache of previous polls for calculating delta rates (bps, pps)
// switchId -> { timestamp, ports: { [portNum]: { inOctets, outOctets, inErrors, outErrors } } }
const pollCache = new Map();

// Persistent monotonic counter storage for simulated devices
// switchId -> { timestamp, ports: { [portNum]: { inOctets, outOctets, inErrors, outErrors, inDiscards, outDiscards } } }
const simulatedCounters = new Map();

export function clearPollCache(switchId) {
  if (switchId) {
    pollCache.delete(switchId);
    simulatedCounters.delete(switchId);
  } else {
    pollCache.clear();
    simulatedCounters.clear();
  }
}

/**
 * Safely parse SNMP 64-bit counter (Counter64) from Buffer or Number to BigInt
 */
export function parseCounter64(val) {
  if (val === null || val === undefined) return 0n;
  if (typeof val === 'bigint') return val;
  if (Buffer.isBuffer(val)) {
    if (val.length >= 8) {
      return val.readBigUInt64BE(0);
    }
    try {
      const hex = val.toString('hex');
      return hex ? BigInt('0x' + hex) : 0n;
    } catch {
      return 0n;
    }
  }
  if (typeof val === 'number') {
    return BigInt(Math.max(0, Math.floor(val)));
  }
  if (typeof val === 'string') {
    try {
      return BigInt(val.trim() || '0');
    } catch {
      return 0n;
    }
  }
  return 0n;
}

/**
 * Calculate counter delta with 32-bit rollover support and 64-bit reset detection
 */
export function calculateCounterDelta(curr, prev, bits = 64) {
  const c = typeof curr === 'bigint' ? curr : parseCounter64(curr);
  const p = typeof prev === 'bigint' ? prev : parseCounter64(prev);

  if (c >= p) {
    return c - p;
  }

  // Counter wrapped or was reset
  if (bits === 32) {
    // 32-bit rollover: (2^32 - prev) + curr
    const max32 = 4294967296n; // 2^32
    return (max32 - p) + c;
  }

  // 64-bit drop indicates device reboot or counter clear -> discard delta
  return 0n;
}

/**
 * Calculate full-duplex utilization percentage safely without division by zero
 */
export function calculateUtilizationPct(rxMbps, txMbps, speedMbps) {
  if (!speedMbps || speedMbps <= 0) return 0;
  const peak = Math.max(Number(rxMbps) || 0, Number(txMbps) || 0);
  const pct = (peak / speedMbps) * 100;
  return Math.min(100, Math.max(0, Math.round(pct * 10) / 10));
}

// Standard IF-MIB OIDs (RFC 2863)
export const OIDS = {
  // System MIB
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  sysName: '1.3.6.1.2.1.1.5.0',

  // IF-MIB table column roots (ifTable 1.3.6.1.2.1.2.2.1)
  ifDescr: '1.3.6.1.2.1.2.2.1.2',
  ifType: '1.3.6.1.2.1.2.2.1.3',
  ifSpeed: '1.3.6.1.2.1.2.2.1.5',
  ifPhysAddress: '1.3.6.1.2.1.2.2.1.6',
  ifOperStatus: '1.3.6.1.2.1.2.2.1.8', // 1=up, 2=down, 3=testing, 4=unknown, 5=dormant, 6=notPresent, 7=lowerLayerDown
  ifInOctets: '1.3.6.1.2.1.2.2.1.10',
  ifInUcastPkts: '1.3.6.1.2.1.2.2.1.11',
  ifInDiscards: '1.3.6.1.2.1.2.2.1.13',
  ifInErrors: '1.3.6.1.2.1.2.2.1.14',
  ifOutOctets: '1.3.6.1.2.1.2.2.1.16',
  ifOutUcastPkts: '1.3.6.1.2.1.2.2.1.17',
  ifOutDiscards: '1.3.6.1.2.1.2.2.1.19',
  ifOutErrors: '1.3.6.1.2.1.2.2.1.20',

  // IF-MIB 64-bit HC counters (ifXTable 1.3.6.1.2.1.31.1.1.1)
  ifHCInOctets: '1.3.6.1.2.1.31.1.1.1.6',
  ifHCInUcastPkts: '1.3.6.1.2.1.31.1.1.1.7',
  ifHCOutOctets: '1.3.6.1.2.1.31.1.1.1.10',
  ifHCOutUcastPkts: '1.3.6.1.2.1.31.1.1.1.11',
  ifHighSpeed: '1.3.6.1.2.1.31.1.1.1.15', // in Mbps
  ifAlias: '1.3.6.1.2.1.31.1.1.1.18', // Port description configured on switch

  // PoE MIB (RFC 3621 / pethMainPseConsumptionPower)
  pethConsumptionPower: '1.3.6.1.2.1.105.1.3.1.1.4.1.1', // total PoE power in Watts
  pethPortPower: '1.3.6.1.2.1.105.1.1.1.3.1', // port power

  // BRIDGE-MIB (STP / RSTP & Port Mapping)
  dot1dBaseBridgeAddress: '1.3.6.1.2.1.17.1.1.0',
  dot1dBasePortIfIndex: '1.3.6.1.2.1.17.1.4.1.2',
  dot1dStpTopChanges: '1.3.6.1.2.1.17.2.4.0',
  dot1dStpDesignatedRoot: '1.3.6.1.2.1.17.2.5.0',

  // Q-BRIDGE-MIB (RFC 2674 VLANs)
  dot1qVlanStaticName: '1.3.6.1.2.1.17.7.1.4.3.1.1',
  dot1qVlanStaticEgressPorts: '1.3.6.1.2.1.17.7.1.4.3.1.2',
  dot1qVlanStaticUntaggedPorts: '1.3.6.1.2.1.17.7.1.4.3.1.4',
  dot1qVlanCurrentEgressPorts: '1.3.6.1.2.1.17.7.1.4.2.1.4',
  dot1qVlanCurrentUntaggedPorts: '1.3.6.1.2.1.17.7.1.4.2.1.5',
  dot1qPvid: '1.3.6.1.2.1.17.7.1.4.5.1.1'
};

/**
 * Walk a single SNMP OID subtree into a Map<suffix, varbind.value>.
 * Resolves to an empty Map on missing/unsupported tables so optional MIBs don't fail the whole poll.
 */
function subtreeMap(session, rootOid, maxRepetitions = 32) {
  return new Promise((resolve) => {
    const result = new Map();
    const prefix = rootOid + '.';
    try {
      session.subtree(
        rootOid,
        maxRepetitions,
        (varbinds) => {
          for (const vb of varbinds) {
            if (!vb || snmp.isVarbindError(vb)) continue;
            if (typeof vb.oid === 'string' && vb.oid.startsWith(prefix)) {
              const suffix = vb.oid.slice(prefix.length);
              result.set(suffix, vb.value);
            }
          }
        },
        () => resolve(result)
      );
    } catch {
      resolve(result);
    }
  });
}

function createSnmpSession(switchData) {
  const ip = switchData.ip;
  const community = switchData.snmpCommunity || 'public';
  const port = Number(switchData.snmpPort || 161);
  const version = switchData.snmpVersion === '1' ? snmp.Version1 : snmp.Version2c;
  const isV3 = String(switchData.snmpVersion) === '3';
  const options = {
    port,
    retries: 1,
    timeout: 1500,
    version: isV3 ? snmp.Version3 : version
  };

  if (isV3) {
    const secLevelStr = switchData.snmpV3SecurityLevel || 'authPriv';
    let secLevel = snmp.SecurityLevel.authPriv;
    if (secLevelStr === 'authNoPriv') secLevel = snmp.SecurityLevel.authNoPriv;
    else if (secLevelStr === 'noAuthNoPriv') secLevel = snmp.SecurityLevel.noAuthNoPriv;

    const authProtoStr = (switchData.snmpV3AuthProtocol || 'sha').toLowerCase();
    let authProto = snmp.AuthProtocols.sha;
    if (authProtoStr === 'md5') authProto = snmp.AuthProtocols.md5;
    else if (authProtoStr === 'sha256') authProto = snmp.AuthProtocols.sha256;
    else if (authProtoStr === 'none') authProto = snmp.AuthProtocols.none;

    const privProtoStr = (switchData.snmpV3PrivProtocol || 'aes').toLowerCase();
    let privProto = snmp.PrivProtocols.aes;
    if (privProtoStr === 'des') privProto = snmp.PrivProtocols.des;
    else if (privProtoStr === 'none') privProto = snmp.PrivProtocols.none;

    const user = {
      name: switchData.snmpV3User || 'admin',
      level: secLevel,
      authProtocol: authProto,
      authKey: switchData.snmpV3AuthKey || '',
      privProtocol: privProto,
      privKey: switchData.snmpV3PrivKey || ''
    };

    return snmp.createV3Session(ip, user, options);
  }

  return snmp.createSession(ip, community, options);
}

function buildIfRowsFromSubtrees(subtrees) {
  const rows = {};
  const ensure = (idx) => {
    const n = Number(idx);
    if (!Number.isInteger(n) || n <= 0) return null;
    if (!rows[n]) rows[n] = { ifIndex: n };
    return rows[n];
  };

  for (const [k, v] of subtrees.ifDescr || []) {
    const r = ensure(k);
    if (r) r.ifDescr = Buffer.isBuffer(v) ? v.toString('utf8') : String(v ?? '');
  }
  for (const [k, v] of subtrees.ifType || []) {
    const r = ensure(k);
    if (r) r.ifType = Number(v);
  }
  for (const [k, v] of subtrees.ifAlias || []) {
    const r = ensure(k);
    if (r) r.ifAlias = Buffer.isBuffer(v) ? v.toString('utf8').trim() : String(v ?? '').trim();
  }
  for (const [k, v] of subtrees.ifOperStatus || []) {
    const r = ensure(k);
    if (r) r.ifOperStatus = Number(v);
  }
  for (const [k, v] of subtrees.ifHighSpeed || []) {
    const r = ensure(k);
    if (r) r.ifHighSpeed = Number(v);
  }
  for (const [k, v] of subtrees.ifSpeed || []) {
    const r = ensure(k);
    if (r && !r.ifHighSpeed) r.ifSpeed = Number(v);
  }
  for (const [k, v] of subtrees.ifHCInOctets || []) {
    const r = ensure(k);
    if (r) r.ifHCInOctets = Number(parseCounter64(v));
  }
  for (const [k, v] of subtrees.ifHCOutOctets || []) {
    const r = ensure(k);
    if (r) r.ifHCOutOctets = Number(parseCounter64(v));
  }
  for (const [k, v] of subtrees.ifInOctets || []) {
    const r = ensure(k);
    if (r && r.ifHCInOctets === undefined) r.ifHCInOctets = Number(parseCounter64(v));
  }
  for (const [k, v] of subtrees.ifOutOctets || []) {
    const r = ensure(k);
    if (r && r.ifHCOutOctets === undefined) r.ifHCOutOctets = Number(parseCounter64(v));
  }
  for (const [k, v] of subtrees.ifInErrors || []) {
    const r = ensure(k);
    if (r) r.ifInErrors = Number(v) || 0;
  }
  for (const [k, v] of subtrees.ifOutErrors || []) {
    const r = ensure(k);
    if (r) r.ifOutErrors = Number(v) || 0;
  }
  for (const [k, v] of subtrees.ifInDiscards || []) {
    const r = ensure(k);
    if (r) r.ifInDiscards = Number(v) || 0;
  }
  for (const [k, v] of subtrees.ifOutDiscards || []) {
    const r = ensure(k);
    if (r) r.ifOutDiscards = Number(v) || 0;
  }

  return rows;
}

/**
 * Extract human-readable port label embedded in RouterOS interface names,
 * e.g. "sfp1-rmc" -> "rmc", "ether2-LAN-TRUNK" -> "LAN-TRUNK".
 */
export function extractLabelFromIfDescr(ifDescr) {
  const s = String(ifDescr || '').trim();
  const m = s.match(/^(?:ether|sfp(?:-?sfpplus|plus)?|combo|qsfp(?:-?plus)?)\d*-(.+)$/i);
  return m ? m[1].trim() : '';
}

function isSfpIfDescr(descr) {
  return /^(?:sfp|qsfp|xfp|xg|te|ten)/i.test(String(descr || '').trim());
}

function isSfpCfgPort(cfgPort) {
  if (cfgPort?.type === 'sfp') return true;
  return /^(?:sfp|qsfp|xfp)/i.test(String(cfgPort?.name || '').trim());
}

function matchIfRowForPort(cfgPort, idx, ifRows, usedIfIndexes = null) {
  const rowList = Object.values(ifRows || {});
  if (rowList.length === 0) return null;

  const isFree = (r) => r && (!usedIfIndexes || !usedIfIndexes.has(r.ifIndex));
  const claim = (r) => {
    if (r && usedIfIndexes && r.ifIndex !== undefined) {
      usedIfIndexes.add(r.ifIndex);
    }
    return r || null;
  };

  const portName = String(cfgPort.name || '').trim().toLowerCase();
  if (portName) {
    // 1. Exact ifDescr match
    const byExact = rowList.find(r => isFree(r) && String(r.ifDescr || '').trim().toLowerCase() === portName);
    if (byExact) return claim(byExact);

    // 2. Prefix match for RouterOS renamed interfaces (e.g. "ether1" -> "ether1-WAN-OTS", "sfp1" -> "sfp1-rmc")
    const byPrefix = rowList.find(r => {
      if (!isFree(r)) return false;
      const descr = String(r.ifDescr || '').trim().toLowerCase();
      return descr.startsWith(`${portName}-`);
    });
    if (byPrefix) return claim(byPrefix);
  }

  // 3. Type-aware matching (prevents SFP ports from grabbing ether1 or vice versa)
  const wantSfp = isSfpCfgPort(cfgPort);
  const physicalRows = rowList.filter(r => isFree(r) && (r.ifType === undefined || Number(r.ifType) === 6));
  const typedCandidates = physicalRows.filter(r => isSfpIfDescr(r.ifDescr) === wantSfp);

  if (wantSfp && typedCandidates.length > 0) {
    // Prefer matching trailing SFP index first (e.g. sfp-sfpplus1 -> sfp1-*), else first free SFP
    const sfpNumMatch = portName.match(/(\d+)$/);
    if (sfpNumMatch) {
      const n = Number(sfpNumMatch[1]);
      const bySfpIdx = typedCandidates.find(r => {
        const d = String(r.ifDescr || '').trim().toLowerCase();
        const m = d.match(/^sfp(\d+)(?:-|$)/);
        return m && Number(m[1]) === n;
      });
      if (bySfpIdx) return claim(bySfpIdx);
    }
    return claim(typedCandidates[0]);
  }

  if (!wantSfp && typedCandidates.length > 0) {
    const portNum = cfgPort.number || (idx + 1);
    const byCopperIdx = typedCandidates.find(r => {
      const d = String(r.ifDescr || '').trim().toLowerCase();
      const m = d.match(/^(?:ether|eth)(\d+)(?:-|$)/);
      return m && Number(m[1]) === portNum;
    });
    if (byCopperIdx) return claim(byCopperIdx);
  }

  // 4. Fallback by ifIndex === portNum / idx + 1 (only if free and same medium when known)
  const portNum = cfgPort.number || (idx + 1);
  if (isFree(ifRows[portNum]) && (ifRows[portNum].ifType === undefined || Number(ifRows[portNum].ifType) === 6)) {
    return claim(ifRows[portNum]);
  }
  if (isFree(ifRows[idx + 1]) && (ifRows[idx + 1].ifType === undefined || Number(ifRows[idx + 1].ifType) === 6)) {
    return claim(ifRows[idx + 1]);
  }

  // 5. Fallback by trailing number inside ifDescr (e.g., GigabitEthernet0/1 -> 1)
  const bySuffix = physicalRows.find(r => {
    const descr = String(r.ifDescr || '');
    const m = descr.match(/(\d+)$/);
    return m && Number(m[1]) === portNum;
  });
  return bySuffix ? claim(bySuffix) : null;
}

function speedMbpsToLabel(speedMbps, fallback = '1G') {
  const n = Number(speedMbps);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  if (n >= 100000) return '100G';
  if (n >= 40000) return '40G';
  if (n >= 25000) return '25G';
  if (n >= 10000) return '10G';
  if (n >= 2500) return '2.5G';
  if (n >= 1000) return '1G';
  if (n >= 100) return '100M';
  return '10M';
}

/**
 * Decode RFC 2674 PortList OCTET STRING into 1-based bridge port numbers.
 * MSB of octet 0 (0x80) represents port 1; LSB of octet 0 (0x01) represents port 8.
 */
export function parsePortListBitmask(val) {
  if (!val) return [];
  const buf = Buffer.isBuffer(val) ? val : null;
  if (!buf || buf.length === 0) return [];
  const ports = [];
  for (let byteIdx = 0; byteIdx < buf.length; byteIdx++) {
    const byte = buf[byteIdx];
    if (byte === 0) continue;
    for (let bit = 0; bit < 8; bit++) {
      if ((byte & (0x80 >> bit)) !== 0) {
        ports.push(byteIdx * 8 + bit + 1);
      }
    }
  }
  return ports;
}

/**
 * Extract VLAN ID (1..4094) from Q-BRIDGE-MIB OID suffix.
 * Static tables use `<vlanId>`; Current tables use `<timeMark>.<vlanId>`.
 */
export function extractVlanIdFromKey(oidSuffix, isCurrentTable = false) {
  if (oidSuffix === null || oidSuffix === undefined) return null;
  const parts = String(oidSuffix).trim().split('.');
  const raw = isCurrentTable ? parts[parts.length - 1] : parts[0];
  if (!/^\d+$/.test(raw || '')) return null;
  const vlanId = Number(raw);
  if (!Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) return null;
  return vlanId;
}

/**
 * Fallback parser for devices (e.g. MikroTik RouterOS) that do not expose Q-BRIDGE-MIB
 * but publish VLAN interfaces in IF-MIB with ifType === 135 (l2vlan).
 */
export function extractVlansFromIfMib(ifRows = {}) {
  const byId = new Map();
  const unparsed = [];

  for (const row of Object.values(ifRows || {})) {
    if (!row || Number(row.ifType) !== 135) continue;
    const rawName = String(row.ifDescr || row.ifName || '').trim();
    if (!rawName) continue;

    let vlanId = null;
    const vlanMatch = rawName.match(/vlan[\s._-]*(\d{1,4})\b/i) || rawName.match(/\.(\d{1,4})$/);
    if (vlanMatch) {
      const parsed = Number(vlanMatch[1]);
      if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 4094) {
        vlanId = parsed;
      }
    }

    if (vlanId === null) {
      unparsed.push(rawName);
      continue;
    }

    if (!byId.has(vlanId)) {
      byId.set(vlanId, {
        id: vlanId,
        name: rawName,
        egressPorts: [],
        untaggedPorts: []
      });
    }
  }

  return {
    vlans: Array.from(byId.values()).sort((a, b) => a.id - b.id),
    unparsed
  };
}

/**
 * Derive per-port VLAN/mode/description/speed configuration from raw IF-MIB & Q-BRIDGE-MIB maps.
 */
export function derivePortVlanConfig({
  switchPorts = [],
  ifRows = {},
  bridgePortToIfIndex = new Map(),
  pvidByBridgePort = new Map(),
  vlansById = new Map(),
  preservePortVlans = false
}) {
  const ifIndexToBridgePort = new Map();
  for (const [bPort, ifIdx] of bridgePortToIfIndex.entries()) {
    ifIndexToBridgePort.set(Number(ifIdx), Number(bPort));
  }

  const vlans = Array.from(vlansById.values())
    .filter(v => v && Number.isInteger(v.id) && v.id >= 1 && v.id <= 4094)
    .sort((a, b) => a.id - b.id)
    .map(v => ({
      id: v.id,
      name: (v.name && String(v.name).trim()) || `VLAN ${v.id}`
    }));

  const usedIfIndexes = new Set();
  const ports = switchPorts.map((cfgPort, idx) => {
    const portNum = cfgPort.number || (idx + 1);
    const ifRow = matchIfRowForPort(cfgPort, idx, ifRows, usedIfIndexes);
    const ifIndex = ifRow?.ifIndex;
    const bridgePort = (ifIndex !== undefined && ifIndexToBridgePort.get(ifIndex))
      || (pvidByBridgePort.has(portNum) ? portNum : undefined);

    const untaggedVlans = [];
    const egressVlans = [];

    if (bridgePort !== undefined) {
      for (const vlan of vlansById.values()) {
        const isEgress = Array.isArray(vlan.egressPorts) && vlan.egressPorts.includes(bridgePort);
        const isUntagged = Array.isArray(vlan.untaggedPorts) && vlan.untaggedPorts.includes(bridgePort);
        if (isEgress) egressVlans.push(vlan.id);
        if (isUntagged) untaggedVlans.push(vlan.id);
      }
    }

    egressVlans.sort((a, b) => a - b);
    untaggedVlans.sort((a, b) => a - b);

    const rawPvid = bridgePort !== undefined ? pvidByBridgePort.get(bridgePort) : undefined;
    const untaggedSet = new Set(untaggedVlans);
    const derivedTagged = egressVlans.filter(id => !untaggedSet.has(id));

    const pvid = preservePortVlans
      ? (cfgPort.pvid || 1)
      : ((Number.isInteger(rawPvid) && rawPvid >= 1 && rawPvid <= 4094)
          ? rawPvid
          : (untaggedVlans[0] || cfgPort.pvid || 1));

    const taggedVlans = preservePortVlans
      ? (Array.isArray(cfgPort.taggedVlans) ? cfgPort.taggedVlans : [])
      : derivedTagged;

    const mode = preservePortVlans
      ? (cfgPort.mode || 'access')
      : (taggedVlans.length > 0 ? 'trunk' : 'access');

    const rawSpeedMbps = ifRow?.ifHighSpeed
      ? Number(ifRow.ifHighSpeed)
      : (ifRow?.ifSpeed ? Math.round(Number(ifRow.ifSpeed) / 1000000) : 0);

    const operStatus = ifRow && Number.isFinite(ifRow.ifOperStatus)
      ? (ifRow.ifOperStatus === 1 ? 'up' : 'down')
      : null;

    return {
      portId: cfgPort.id,
      number: portNum,
      name: ifRow?.ifDescr || cfgPort.name || `ether${portNum}`,
      description: (ifRow?.ifAlias && String(ifRow.ifAlias).trim())
        || extractLabelFromIfDescr(ifRow?.ifDescr)
        || (cfgPort.description || ''),
      pvid,
      untaggedVlans,
      taggedVlans,
      mode,
      speed: rawSpeedMbps > 0 ? speedMbpsToLabel(rawSpeedMbps, cfgPort.speed || '1G') : (cfgPort.speed || '1G'),
      speedMbps: rawSpeedMbps,
      operStatus
    };
  });

  return { vlans, ports };
}

/**
 * Compare discovered SNMP VLAN & port configuration against stored switch/VLAN records.
 */
export function buildSnmpSyncDiff({ switchData, existingVlans = [], discovered = { vlans: [], ports: [] } }) {
  const existingVlanMap = new Map(existingVlans.map(v => [Number(v.id), v]));
  const storedPortMap = new Map((switchData?.ports || []).map(p => [Number(p.number), p]));

  const vlans = (discovered.vlans || []).map(v => {
    const existing = existingVlanMap.get(Number(v.id));
    const exists = Boolean(existing);
    const nameChanged = exists && String(existing.name || '').trim() !== String(v.name || '').trim();
    return {
      id: Number(v.id),
      name: v.name || `VLAN ${v.id}`,
      existingName: existing?.name || null,
      exists,
      changed: !exists || nameChanged
    };
  });

  const normalizeTagged = (arr) => Array.from(new Set((arr || []).map(Number).filter(Number.isFinite))).sort((a, b) => a - b);

  const ports = (discovered.ports || []).map(dPort => {
    const cur = storedPortMap.get(Number(dPort.number)) || {};
    const curTagged = normalizeTagged(cur.taggedVlans);
    const discTagged = normalizeTagged(dPort.taggedVlans);
    const curMode = cur.mode || 'access';
    const discMode = dPort.mode || 'access';
    const curDesc = String(cur.description || '').trim();
    const discDesc = String(dPort.description || '').trim();
    const curPvid = Number(cur.pvid || 1);
    const discPvid = Number(dPort.pvid || 1);

    const changedFields = [];
    if (curPvid !== discPvid) changedFields.push('pvid');
    if (JSON.stringify(curTagged) !== JSON.stringify(discTagged)) changedFields.push('taggedVlans');
    if (curMode !== discMode) changedFields.push('mode');
    if (discDesc && curDesc !== discDesc) changedFields.push('description');
    if (dPort.speed && cur.speed && cur.speed !== dPort.speed) changedFields.push('speed');
    if (dPort.operStatus === 'up' && cur.enabled === false) changedFields.push('enabled');

    return {
      portId: dPort.portId || cur.id,
      number: Number(dPort.number),
      current: {
        name: cur.name || `ether${dPort.number}`,
        pvid: curPvid,
        taggedVlans: curTagged,
        mode: curMode,
        description: cur.description || '',
        speed: cur.speed || ''
      },
      discovered: {
        name: dPort.name || cur.name || `ether${dPort.number}`,
        pvid: discPvid,
        taggedVlans: discTagged,
        mode: discMode,
        description: dPort.description || '',
        speed: dPort.speed || '',
        operStatus: dPort.operStatus || null
      },
      hasChanges: changedFields.length > 0,
      changedFields
    };
  });

  const discoveredSysName = String(discovered.sysName || '').trim();
  const discoveredSysDescr = String(discovered.sysDescr || '').trim();
  const storedName = String(switchData?.name || '').trim();
  const identity = {
    sysName: discoveredSysName || null,
    sysDescr: discoveredSysDescr || null,
    storedName: storedName || null,
    nameDrift: Boolean(discoveredSysName && storedName && discoveredSysName.toLowerCase() !== storedName.toLowerCase()),
    modelHint: discoveredSysDescr || null
  };

  const summary = {
    totalVlans: vlans.length,
    newVlans: vlans.filter(v => !v.exists).length,
    changedVlans: vlans.filter(v => v.exists && v.changed).length,
    totalPorts: ports.length,
    changedPorts: ports.filter(p => p.hasChanges).length,
    nameDrift: identity.nameDrift
  };

  return { vlans, ports, identity, summary };
}

/**
 * Poll live IF-MIB + Q-BRIDGE-MIB VLAN configuration for sync preview.
 */
export async function pollSwitchVlanConfig(switchData) {
  if (switchData.snmpEnabled === false) {
    return {
      success: false,
      online: false,
      source: 'disabled',
      error: 'SNMP-мониторинг отключен в параметрах коммутатора',
      warnings: [],
      vlans: [],
      ports: []
    };
  }

  const snmpMode = switchData.snmpMode || 'auto';
  if (snmpMode === 'simulation') {
    const ports = (switchData.ports || []).map((p, idx) => ({
      portId: p.id,
      number: p.number || (idx + 1),
      name: p.name || `ether${p.number || idx + 1}`,
      description: p.description || '',
      pvid: Number(p.pvid || 1),
      untaggedVlans: [Number(p.pvid || 1)],
      taggedVlans: Array.isArray(p.taggedVlans) ? [...p.taggedVlans] : [],
      mode: p.mode || ((p.taggedVlans || []).length > 0 ? 'trunk' : 'access'),
      speed: p.speed || (p.type === 'sfp' ? '10G' : '1G'),
      speedMbps: p.type === 'sfp' ? 10000 : 1000,
      operStatus: p.enabled !== false && (Boolean(p.linkedSwitchId) || Boolean(p.connectedTo)) ? 'up' : 'down'
    }));
    const vlanIds = new Set();
    ports.forEach(p => {
      if (p.pvid) vlanIds.add(p.pvid);
      (p.taggedVlans || []).forEach(id => vlanIds.add(id));
    });
    return {
      success: true,
      online: true,
      source: 'simulation',
      sysName: switchData.name,
      sysDescr: `${switchData.vendor || ''} ${switchData.model || ''} (Симуляция)`.trim(),
      uptime: '—',
      warnings: ['Включен режим симуляции: показаны данные текущей карточки.'],
      vlans: Array.from(vlanIds).sort((a, b) => a - b).map(id => ({ id, name: `VLAN ${id}` })),
      ports
    };
  }

  const ip = switchData.ip;
  if (!ip) {
    return {
      success: false,
      online: false,
      source: 'none',
      error: 'У коммутатора не указан IP-адрес',
      warnings: [],
      vlans: [],
      ports: []
    };
  }

  const ping = await pingHost(ip, 800);
  if (!ping.online) {
    return {
      success: false,
      online: false,
      source: 'offline',
      error: `Коммутатор ${ip} не отвечает на ICMP Ping`,
      warnings: [],
      vlans: [],
      ports: []
    };
  }

  let session = null;
  try {
    session = createSnmpSession(switchData);
  } catch (e) {
    return {
      success: false,
      online: false,
      source: 'error',
      error: `Ошибка инициализации SNMP: ${e.message}`,
      warnings: [],
      vlans: [],
      ports: []
    };
  }

  const warnings = [];
  try {
    const sysInfo = await new Promise((resolve, reject) => {
      session.get([OIDS.sysDescr, OIDS.sysUpTime, OIDS.sysName], (err, vbs) => {
        if (err) return reject(err);
        resolve({
          sysDescr: vbs[0]?.value ? vbs[0].value.toString() : '',
          uptime: formatUpTime(vbs[1]?.value ? Number(vbs[1].value) : 0),
          sysName: vbs[2]?.value ? vbs[2].value.toString() : switchData.name
        });
      });
    });

    const [
      ifDescr,
      ifType,
      ifAlias,
      ifOperStatus,
      ifHighSpeed,
      ifSpeed,
      bridgePortMapRaw,
      pvidRaw,
      vlanStaticNameRaw,
      vlanStaticEgressRaw,
      vlanStaticUntaggedRaw
    ] = await Promise.all([
      subtreeMap(session, OIDS.ifDescr),
      subtreeMap(session, OIDS.ifType),
      subtreeMap(session, OIDS.ifAlias),
      subtreeMap(session, OIDS.ifOperStatus),
      subtreeMap(session, OIDS.ifHighSpeed),
      subtreeMap(session, OIDS.ifSpeed),
      subtreeMap(session, OIDS.dot1dBasePortIfIndex),
      subtreeMap(session, OIDS.dot1qPvid),
      subtreeMap(session, OIDS.dot1qVlanStaticName),
      subtreeMap(session, OIDS.dot1qVlanStaticEgressPorts),
      subtreeMap(session, OIDS.dot1qVlanStaticUntaggedPorts)
    ]);

    let egressSource = vlanStaticEgressRaw;
    let untaggedSource = vlanStaticUntaggedRaw;
    let usingCurrentTables = false;

    if (egressSource.size === 0) {
      const [curEgress, curUntagged] = await Promise.all([
        subtreeMap(session, OIDS.dot1qVlanCurrentEgressPorts),
        subtreeMap(session, OIDS.dot1qVlanCurrentUntaggedPorts)
      ]);
      if (curEgress.size > 0) {
        egressSource = curEgress;
        untaggedSource = curUntagged;
        usingCurrentTables = true;
      }
    }

    const ifRows = buildIfRowsFromSubtrees({ ifDescr, ifType, ifAlias, ifOperStatus, ifHighSpeed, ifSpeed });

    const bridgePortToIfIndex = new Map();
    for (const [k, v] of bridgePortMapRaw.entries()) {
      const bPort = Number(k);
      const ifIdx = Number(v);
      if (Number.isInteger(bPort) && Number.isInteger(ifIdx)) {
        bridgePortToIfIndex.set(bPort, ifIdx);
      }
    }

    const pvidByBridgePort = new Map();
    for (const [k, v] of pvidRaw.entries()) {
      const bPort = Number(k);
      const pvid = Number(v);
      if (Number.isInteger(bPort) && Number.isInteger(pvid) && pvid >= 1 && pvid <= 4094) {
        pvidByBridgePort.set(bPort, pvid);
      }
    }

    const vlansById = new Map();
    const ensureVlan = (id) => {
      if (!vlansById.has(id)) vlansById.set(id, { id, name: `VLAN ${id}`, egressPorts: [], untaggedPorts: [] });
      return vlansById.get(id);
    };

    for (const [k, v] of vlanStaticNameRaw.entries()) {
      const id = extractVlanIdFromKey(k, false);
      if (!id) continue;
      const vlan = ensureVlan(id);
      const name = Buffer.isBuffer(v) ? v.toString('utf8').trim() : String(v ?? '').trim();
      if (name) vlan.name = name;
    }

    for (const [k, v] of egressSource.entries()) {
      const id = extractVlanIdFromKey(k, usingCurrentTables);
      if (!id) continue;
      ensureVlan(id).egressPorts = parsePortListBitmask(v);
    }

    for (const [k, v] of untaggedSource.entries()) {
      const id = extractVlanIdFromKey(k, usingCurrentTables);
      if (!id) continue;
      ensureVlan(id).untaggedPorts = parsePortListBitmask(v);
    }

    let preservePortVlans = false;
    if (vlansById.size === 0 && pvidByBridgePort.size === 0) {
      const ifMibVlans = extractVlansFromIfMib(ifRows);
      if (ifMibVlans.vlans.length > 0) {
        preservePortVlans = true;
        for (const v of ifMibVlans.vlans) {
          vlansById.set(v.id, v);
        }
        let msg = `Q-BRIDGE-MIB пуст (типично для MikroTik RouterOS). Найдено ${ifMibVlans.vlans.length} VLAN через IF-MIB (ifType=135). Привязка VLAN к портам (tagged/untagged) сохранена без изменений.`;
        if (ifMibVlans.unparsed.length > 0) {
          msg += ` Без числового ID: ${ifMibVlans.unparsed.join(', ')}.`;
        }
        warnings.push(msg);
      } else {
        preservePortVlans = true;
        warnings.push('Коммутатор не вернул данные Q-BRIDGE-MIB (VLAN). Проверьте, что на устройстве включён SNMP и поддерживается Q-BRIDGE-MIB.');
      }
    }

    const derived = derivePortVlanConfig({
      switchPorts: switchData.ports || [],
      ifRows,
      bridgePortToIfIndex,
      pvidByBridgePort,
      vlansById,
      preservePortVlans
    });

    return {
      success: true,
      online: true,
      source: 'snmp-live',
      sysName: sysInfo.sysName,
      sysDescr: sysInfo.sysDescr,
      uptime: sysInfo.uptime,
      warnings,
      vlans: derived.vlans,
      ports: derived.ports
    };
  } catch (err) {
    return {
      success: false,
      online: false,
      source: 'snmp-error',
      error: `SNMP-ошибка при опросе ${ip}: ${err.message}`,
      warnings,
      vlans: [],
      ports: []
    };
  } finally {
    try { session.close(); } catch { /* ignore */ }
  }
}

/**
 * Parse 6-byte MAC Buffer into colon-separated uppercase hex string.
 */
export function parseMacBuffer(val) {
  if (!val) return '';
  if (Buffer.isBuffer(val) && val.length >= 6) {
    return Array.from(val.subarray(0, 6))
      .map(b => b.toString(16).padStart(2, '0').toUpperCase())
      .join(':');
  }
  const clean = String(val).replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  if (clean.length === 12) {
    return clean.match(/.{1,2}/g).join(':');
  }
  return '';
}

/**
 * Parse 8-byte BRIDGE-MIB BridgeId (2-byte priority + 6-byte MAC).
 */
export function parseStpBridgeId(val) {
  if (!val) return null;
  if (Buffer.isBuffer(val) && val.length >= 8) {
    const priority = val.readUInt16BE(0);
    const mac = parseMacBuffer(val.subarray(2, 8));
    return { priority, mac, raw: `${priority}/${mac}` };
  }
  const clean = String(val).replace(/[^a-fA-F0-9]/g, '').toUpperCase();
  if (clean.length === 16) {
    const priority = parseInt(clean.slice(0, 4), 16);
    const mac = clean.slice(4, 16).match(/.{1,2}/g).join(':');
    return { priority, mac, raw: `${priority}/${mac}` };
  }
  return null;
}

/**
 * Perform pure SNMP v2c query against a network switch.
 * If switch is offline / unreachable, fallback seamlessly to intelligent simulated telemetry
 * based on configured link state so development and offline environments work reliably.
 */
export async function pollSwitchTelemetry(switchData) {
  if (switchData.snmpEnabled === false) {
    return {
      success: false,
      online: false,
      source: 'disabled',
      error: 'SNMP-мониторинг отключен в параметрах коммутатора',
      timestamp: new Date().toISOString()
    };
  }

  const snmpMode = switchData.snmpMode || 'auto'; // 'auto' | 'live' | 'simulation'

  // If user selected explicit Simulation mode, skip network queries
  if (snmpMode === 'simulation') {
    return generateFallbackTelemetry(switchData, true, 'Режим симуляции (демонстрационные счетчики IF-MIB)');
  }

  const ip = switchData.ip;
  const community = switchData.snmpCommunity || 'public';
  const port = switchData.snmpPort || 161;
  const version = switchData.snmpVersion === '1' ? snmp.Version1 : snmp.Version2c;
  const timeout = 1500;

  if (!ip) {
    return {
      success: false,
      online: false,
      source: 'none',
      error: 'У коммутатора не указан IP-адрес',
      timestamp: new Date().toISOString()
    };
  }

  // First verify ICMP reachability
  const ping = await pingHost(ip, 800);
  if (!ping.online) {
    return {
      success: false,
      online: false,
      pingOnline: false,
      diagnostics: 'icmp_offline',
      source: snmpMode === 'live' ? 'snmp-live' : 'offline',
      switchId: switchData.id,
      error: `Коммутатор ${ip} не отвечает на ICMP Ping`,
      timestamp: new Date().toISOString(),
      ports: []
    };
  }

  const isV3 = String(switchData.snmpVersion) === '3';
  const targetLabel = isV3 
    ? `v3-пользователь: "${switchData.snmpV3User || 'admin'}", уровень: ${switchData.snmpV3SecurityLevel || 'authPriv'}` 
    : `SNMP v${switchData.snmpVersion === '1' ? '1' : '2c'} (community скрыт)`;

  return new Promise((resolve) => {
    const options = {
      port: Number(port),
      retries: 1,
      timeout: timeout,
      version: isV3 ? snmp.Version3 : version
    };

    let session = null;
    try {
      if (isV3) {
        const secLevelStr = switchData.snmpV3SecurityLevel || 'authPriv';
        let secLevel = snmp.SecurityLevel.authPriv;
        if (secLevelStr === 'authNoPriv') secLevel = snmp.SecurityLevel.authNoPriv;
        else if (secLevelStr === 'noAuthNoPriv') secLevel = snmp.SecurityLevel.noAuthNoPriv;

        const authProtoStr = (switchData.snmpV3AuthProtocol || 'sha').toLowerCase();
        let authProto = snmp.AuthProtocols.sha;
        if (authProtoStr === 'md5') authProto = snmp.AuthProtocols.md5;
        else if (authProtoStr === 'sha256') authProto = snmp.AuthProtocols.sha256;
        else if (authProtoStr === 'none') authProto = snmp.AuthProtocols.none;

        const privProtoStr = (switchData.snmpV3PrivProtocol || 'aes').toLowerCase();
        let privProto = snmp.PrivProtocols.aes;
        if (privProtoStr === 'des') privProto = snmp.PrivProtocols.des;
        else if (privProtoStr === 'none') privProto = snmp.PrivProtocols.none;

        const user = {
          name: switchData.snmpV3User || 'admin',
          level: secLevel,
          authProtocol: authProto,
          authKey: switchData.snmpV3AuthKey || '',
          privProtocol: privProto,
          privKey: switchData.snmpV3PrivKey || ''
        };

        session = snmp.createV3Session(ip, user, options);
      } else {
        session = snmp.createSession(ip, community, options);
      }
    } catch (e) {
      if (snmpMode === 'live') {
        return resolve({
          success: false,
          online: false,
          source: 'snmp-live',
          error: `Ошибка инициализации SNMP: ${e.message}`,
          timestamp: new Date().toISOString()
        });
      }
      return resolve(generateFallbackTelemetry(switchData, true, `Ошибка инициализации SNMP: ${e.message}`));
    }

    const sysOids = [OIDS.sysDescr, OIDS.sysUpTime, OIDS.sysName];

    session.get(sysOids, async (err, varbinds) => {
      if (err) {
        session.close();
        return resolve({
          success: false,
          online: false,
          pingOnline: true,
          diagnostics: 'snmp_timeout',
          source: snmpMode === 'live' ? 'snmp-live' : 'offline',
          switchId: switchData.id,
          error: `ICMP OK, но SNMP Timeout: коммутатор ${ip}:${port} не ответил (${targetLabel}) — проверьте SNMP community/ACL`,
          timestamp: new Date().toISOString(),
          ports: []
        });
      }

      const sysDescr = varbinds[0]?.value ? varbinds[0].value.toString() : '';
      const uptimeRaw = varbinds[1]?.value ? Number(varbinds[1].value) : 0;
      const uptimeStr = formatUpTime(uptimeRaw);
      const sysName = varbinds[2]?.value ? varbinds[2].value.toString() : switchData.name;

      // Walk real IF-MIB columns in parallel (missing optional columns resolve to empty maps)
      const [
        ifDescr,
        ifAlias,
        ifOperStatus,
        ifHighSpeed,
        ifSpeed,
        ifHCInOctets,
        ifHCOutOctets,
        ifInOctets,
        ifOutOctets,
        ifInErrors,
        ifOutErrors,
        ifInDiscards,
        ifOutDiscards
      ] = await Promise.all([
        subtreeMap(session, OIDS.ifDescr),
        subtreeMap(session, OIDS.ifAlias),
        subtreeMap(session, OIDS.ifOperStatus),
        subtreeMap(session, OIDS.ifHighSpeed),
        subtreeMap(session, OIDS.ifSpeed),
        subtreeMap(session, OIDS.ifHCInOctets),
        subtreeMap(session, OIDS.ifHCOutOctets),
        subtreeMap(session, OIDS.ifInOctets),
        subtreeMap(session, OIDS.ifOutOctets),
        subtreeMap(session, OIDS.ifInErrors),
        subtreeMap(session, OIDS.ifOutErrors),
        subtreeMap(session, OIDS.ifInDiscards),
        subtreeMap(session, OIDS.ifOutDiscards)
      ]);

      const ifRows = buildIfRowsFromSubtrees({
        ifDescr,
        ifAlias,
        ifOperStatus,
        ifHighSpeed,
        ifSpeed,
        ifHCInOctets,
        ifHCOutOctets,
        ifInOctets,
        ifOutOctets,
        ifInErrors,
        ifOutErrors,
        ifInDiscards,
        ifOutDiscards
      });

      const portsStats = parseSnmpTableToPorts(switchData, ifRows);
      const aggregated = calculateTrafficDeltas(switchData.id, portsStats);

      const stpOids = [
        OIDS.dot1dBaseBridgeAddress,
        OIDS.dot1dStpDesignatedRoot,
        OIDS.dot1dStpTopChanges
      ];

      session.get(stpOids, (stpErr, stpVarbinds) => {
        session.close();

        let stp = null;
        if (!stpErr && Array.isArray(stpVarbinds)) {
          const bridgeMac = !snmp.isVarbindError(stpVarbinds[0]) ? parseMacBuffer(stpVarbinds[0]?.value) : '';
          const rootInfo = !snmp.isVarbindError(stpVarbinds[1]) ? parseStpBridgeId(stpVarbinds[1]?.value) : null;
          const topChanges = !snmp.isVarbindError(stpVarbinds[2]) ? Number(stpVarbinds[2]?.value || 0) : 0;

          if (rootInfo || bridgeMac) {
            const localMac = bridgeMac || (switchData.mac || '').toUpperCase();
            stp = {
              bridgeMac: localMac,
              designatedRootMac: rootInfo?.mac || localMac,
              designatedRootPriority: rootInfo?.priority ?? 32768,
              topChanges: Number.isFinite(topChanges) ? topChanges : 0,
              isRootBridge: Boolean(rootInfo?.mac && localMac && rootInfo.mac === localMac)
            };
          }
        }

        resolve({
          success: true,
          online: true,
          source: 'snmp-live',
          switchId: switchData.id,
          switchName: sysName,
          sysDescr,
          uptime: uptimeStr,
          rtt: ping.rtt || 0,
          timestamp: new Date().toISOString(),
          stp,
          metrics: {
            cpuUsagePercent: null,
            temperatureC: null,
            totalInMbps: aggregated.totalInMbps,
            totalOutMbps: aggregated.totalOutMbps,
            totalErrors: aggregated.totalErrors,
            poeWattsUsed: aggregated.poeWattsUsed,
            poeBudget: switchData.poeBudget || 0
          },
          ports: aggregated.ports
        });
      });
    });
  });
}

/**
 * Format sysUpTime timeticks to human readable string
 */
function formatUpTime(timeticks) {
  if (!timeticks) return '0д 0ч 0м';
  const totalSeconds = Math.floor(timeticks / 100);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  return `${days}д ${hours}ч ${mins}м`;
}

/**
 * Parse raw SNMP table results into structured port records
 */
function parseSnmpTableToPorts(switchData, ifRows) {
  const portsList = [];
  const configuredPorts = switchData.ports || [];

  const usedIfIndexes = new Set();
  configuredPorts.forEach((cfgPort, idx) => {
    const portNum = cfgPort.number || (idx + 1);
    const row = matchIfRowForPort(cfgPort, idx, ifRows, usedIfIndexes);

    const operStatus = row && Number.isFinite(row.ifOperStatus)
      ? (row.ifOperStatus === 1 ? 'up' : 'down')
      : 'unknown';
    const speedMbps = row?.ifHighSpeed
      ? Number(row.ifHighSpeed)
      : (row?.ifSpeed ? Math.round(Number(row.ifSpeed) / 1000000) : 0);
    const inOctets = row?.ifHCInOctets ?? 0;
    const outOctets = row?.ifHCOutOctets ?? 0;
    const inErrors = row?.ifInErrors ?? 0;
    const outErrors = row?.ifOutErrors ?? 0;
    const inDiscards = row?.ifInDiscards ?? 0;
    const outDiscards = row?.ifOutDiscards ?? 0;

    portsList.push({
      portId: cfgPort.id,
      number: portNum,
      name: row?.ifDescr || cfgPort.name || `ether${portNum}`,
      alias: row?.ifAlias || '',
      operStatus,
      speedMbps,
      inOctets,
      outOctets,
      inErrors,
      outErrors,
      inDiscards,
      outDiscards,
      poe: cfgPort.poe,
      poeWatts: Number(cfgPort.poeWatts || 0)
    });
  });

  return portsList;
}

/**
 * Calculate traffic throughput rates (Mbit/s, errors) between successive polling intervals
 */
function calculateTrafficDeltas(switchId, currentPorts) {
  const now = Date.now();
  const cached = pollCache.get(switchId);
  const timeDeltaSec = cached ? Math.max(1, (now - cached.timestamp) / 1000) : 5;

  let totalInBits = 0;
  let totalOutBits = 0;
  let totalErrors = 0;
  let poeWattsUsed = 0;

  const processedPorts = currentPorts.map(p => {
    let rxMbps = 0;
    let txMbps = 0;
    let deltaErrors = 0;

    if (cached && cached.ports[p.number]) {
      const prev = cached.ports[p.number];
      const deltaIn = Math.max(0, p.inOctets - prev.inOctets);
      const deltaOut = Math.max(0, p.outOctets - prev.outOctets);
      rxMbps = Math.round(((deltaIn * 8) / (timeDeltaSec * 1000000)) * 100) / 100;
      txMbps = Math.round(((deltaOut * 8) / (timeDeltaSec * 1000000)) * 100) / 100;
      deltaErrors = Math.max(0, (p.inErrors + p.outErrors) - (prev.inErrors + prev.outErrors));
    } else {
      // First live poll establishes counter baseline; rates start on next poll
      rxMbps = 0;
      txMbps = 0;
    }

    if (p.poe && p.poeWatts > 0) {
      poeWattsUsed += p.poeWatts;
    }

    totalInBits += rxMbps;
    totalOutBits += txMbps;
    totalErrors += (p.inErrors + p.outErrors);

    return {
      ...p,
      rxMbps,
      txMbps,
      recentErrors: deltaErrors,
      hasErrors: (p.inErrors + p.outErrors) > 0
    };
  });

  // Update memory cache for next calculation
  const newPortCache = {};
  currentPorts.forEach(p => {
    newPortCache[p.number] = {
      inOctets: p.inOctets,
      outOctets: p.outOctets,
      inErrors: p.inErrors,
      outErrors: p.outErrors
    };
  });
  pollCache.set(switchId, { timestamp: now, ports: newPortCache });

  return {
    ports: processedPorts,
    totalInMbps: Math.round(totalInBits * 10) / 10,
    totalOutMbps: Math.round(totalOutBits * 10) / 10,
    totalErrors,
    poeWattsUsed: Math.round(poeWattsUsed)
  };
}

/**
 * Generate intelligent simulated telemetry when switch is offline or in lab environment
 */
export function generateFallbackTelemetry(switchData, isReachablePing, reasonMsg) {
  const configuredPorts = switchData.ports || [];
  let poeWattsUsed = 0;
  let totalInMbps = 0;
  let totalOutMbps = 0;
  const now = Date.now();

  let switchSim = simulatedCounters.get(switchData.id);
  if (!switchSim) {
    switchSim = { timestamp: now, ports: {} };
    simulatedCounters.set(switchData.id, switchSim);
  }
  const timeElapsedSec = Math.max(1, Math.min(60, (now - switchSim.timestamp) / 1000));
  switchSim.timestamp = now;

  const ports = configuredPorts.map((p, idx) => {
    const portNum = p.number || (idx + 1);
    // Port is considered UP if enabled and connected to another switch or device
    const isUp = p.enabled !== false && (Boolean(p.linkedSwitchId) || Boolean(p.connectedTo));
    
    let rxMbps = 0;
    let txMbps = 0;
    const isHighSpeed = p.speed === '10G' || p.type === 'sfp';
    const speedMbps = isHighSpeed ? 10000 : 1000;

    let portSim = switchSim.ports[portNum];
    if (!portSim) {
      portSim = {
        inOctets: BigInt(Math.floor(Math.random() * 500000000) + 10000000),
        outOctets: BigInt(Math.floor(Math.random() * 300000000) + 5000000),
        inErrors: portNum === 24 ? 3n : 0n,
        outErrors: 0n,
        inDiscards: 0n,
        outDiscards: 0n
      };
      switchSim.ports[portNum] = portSim;
    }

    if (isUp) {
      rxMbps = Math.round((Math.random() * (isHighSpeed ? 140 : 35) + 1.5) * 10) / 10;
      txMbps = Math.round((Math.random() * (isHighSpeed ? 95 : 18) + 0.8) * 10) / 10;

      // Monotonically advance cumulative counters based on simulated bandwidth
      const deltaInBytes = BigInt(Math.floor((rxMbps * 1000000 / 8) * timeElapsedSec));
      const deltaOutBytes = BigInt(Math.floor((txMbps * 1000000 / 8) * timeElapsedSec));
      portSim.inOctets += deltaInBytes;
      portSim.outOctets += deltaOutBytes;

      if (portNum === 24 && Math.random() < 0.05) {
        portSim.inErrors += 1n;
      }
    }

    if (p.poe && isUp) {
      poeWattsUsed += p.poeWatts || (portNum % 3 === 0 ? 25.5 : 12.8);
    }

    totalInMbps += rxMbps;
    totalOutMbps += txMbps;

    const inErrorsNum = Number(portSim.inErrors);
    const outErrorsNum = Number(portSim.outErrors);
    const inDiscardsNum = Number(portSim.inDiscards);
    const outDiscardsNum = Number(portSim.outDiscards);

    return {
      portId: p.id,
      number: portNum,
      name: p.name || `ether${portNum}`,
      operStatus: isUp ? 'up' : 'down',
      speedMbps,
      rxMbps,
      txMbps,
      utilizationPct: calculateUtilizationPct(rxMbps, txMbps, speedMbps),
      inOctets: Number(portSim.inOctets),
      outOctets: Number(portSim.outOctets),
      inErrors: inErrorsNum,
      outErrors: outErrorsNum,
      inDiscards: inDiscardsNum,
      outDiscards: outDiscardsNum,
      recentErrors: 0,
      hasErrors: (inErrorsNum + outErrorsNum) > 0,
      poe: p.poe,
      poeWatts: isUp && p.poe ? (p.poeWatts || 14.2) : 0
    };
  });

  const isCore = switchData.role === 'core' || (switchData.name || '').toLowerCase().includes('core');
  const localMac = (switchData.mac || '00:00:00:00:00:00').toUpperCase();
  const stp = {
    bridgeMac: localMac,
    designatedRootMac: isCore ? localMac : 'B8:69:F4:01:22:33',
    designatedRootPriority: isCore ? 4096 : 32768,
    topChanges: 0,
    isRootBridge: isCore
  };

  return {
    success: true,
    online: isReachablePing,
    source: isReachablePing ? 'simulation-reachable' : 'simulation-lab',
    switchId: switchData.id,
    switchName: switchData.name,
    sysDescr: `${switchData.vendor} ${switchData.model} (SNMP Poller Lab Simulation)`,
    uptime: '14д 6ч 32м',
    rtt: isReachablePing ? 3 : 1,
    timestamp: new Date().toISOString(),
    notice: reasonMsg,
    stp,
    metrics: {
      cpuUsagePercent: Math.round(14 + Math.random() * 12),
      temperatureC: Math.round(41 + Math.random() * 4),
      totalInMbps: Math.round(totalInMbps * 10) / 10,
      totalOutMbps: Math.round(totalOutMbps * 10) / 10,
      totalErrors: ports.reduce((acc, p) => acc + p.inErrors, 0),
      poeWattsUsed: Math.round(poeWattsUsed),
      poeBudget: switchData.poeBudget || 370
    },
    ports
  };
}
