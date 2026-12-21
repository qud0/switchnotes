import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OIDS,
  parsePortListBitmask,
  extractVlanIdFromKey,
  extractVlansFromIfMib,
  extractLabelFromIfDescr,
  derivePortVlanConfig,
  buildSnmpSyncDiff,
  pollSwitchTelemetry
} from '../server/snmpPoller.js';

test('OIDS includes Q-BRIDGE-MIB and BRIDGE-MIB port mapping OIDs', () => {
  assert.equal(OIDS.dot1dBasePortIfIndex, '1.3.6.1.2.1.17.1.4.1.2');
  assert.equal(OIDS.dot1qVlanStaticName, '1.3.6.1.2.1.17.7.1.4.3.1.1');
  assert.equal(OIDS.dot1qVlanStaticEgressPorts, '1.3.6.1.2.1.17.7.1.4.3.1.2');
  assert.equal(OIDS.dot1qVlanStaticUntaggedPorts, '1.3.6.1.2.1.17.7.1.4.3.1.4');
  assert.equal(OIDS.dot1qVlanCurrentEgressPorts, '1.3.6.1.2.1.17.7.1.4.2.1.4');
  assert.equal(OIDS.dot1qVlanCurrentUntaggedPorts, '1.3.6.1.2.1.17.7.1.4.2.1.5');
  assert.equal(OIDS.dot1qPvid, '1.3.6.1.2.1.17.7.1.4.5.1.1');
});

test('parsePortListBitmask decodes RFC 2674 MSB-first port bitmasks', () => {
  // Byte 0: 0x81 = 1000_0001 -> ports 1 and 8
  // Byte 1: 0x80 = 1000_0000 -> port 9
  const buf = Buffer.from([0x81, 0x80]);
  assert.deepEqual(parsePortListBitmask(buf), [1, 8, 9]);

  // Empty / null / undefined
  assert.deepEqual(parsePortListBitmask(Buffer.alloc(0)), []);
  assert.deepEqual(parsePortListBitmask(null), []);
  assert.deepEqual(parsePortListBitmask(undefined), []);
});

test('extractVlanIdFromKey handles static and current Q-BRIDGE-MIB OID suffixes', () => {
  assert.equal(extractVlanIdFromKey('10', false), 10);
  assert.equal(extractVlanIdFromKey('200', false), 200);
  assert.equal(extractVlanIdFromKey('0.10', true), 10);
  assert.equal(extractVlanIdFromKey('12345.4094', true), 4094);
  assert.equal(extractVlanIdFromKey('invalid', false), null);
  assert.equal(extractVlanIdFromKey('0', false), null);
  assert.equal(extractVlanIdFromKey('5000', false), null);
});

test('derivePortVlanConfig computes pvid, tagged/untagged VLANs, mode, speed, and alias', () => {
  const switchPorts = [
    { id: 'p1', number: 1, name: 'ether1', pvid: 1, taggedVlans: [], mode: 'access' },
    { id: 'p2', number: 2, name: 'ether2', pvid: 1, taggedVlans: [], mode: 'access' }
  ];
  const ifRows = {
    101: {
      ifIndex: 101,
      ifDescr: 'ether1',
      ifAlias: 'PC-Alice',
      ifOperStatus: 1,
      ifHighSpeed: 1000
    },
    102: {
      ifIndex: 102,
      ifDescr: 'ether2',
      ifAlias: 'Uplink-Core',
      ifOperStatus: 1,
      ifHighSpeed: 10000
    }
  };
  const bridgePortToIfIndex = new Map([
    [1, 101],
    [2, 102]
  ]);
  const pvidByBridgePort = new Map([
    [1, 20],
    [2, 10]
  ]);
  const vlansById = new Map([
    [10, { id: 10, name: 'MGMT', egressPorts: [2], untaggedPorts: [2] }],
    [20, { id: 20, name: 'OFFICE', egressPorts: [1, 2], untaggedPorts: [1] }],
    [30, { id: 30, name: 'WIFI', egressPorts: [2], untaggedPorts: [] }]
  ]);

  const result = derivePortVlanConfig({
    switchPorts,
    ifRows,
    bridgePortToIfIndex,
    pvidByBridgePort,
    vlansById
  });

  assert.equal(result.vlans.length, 3);
  assert.deepEqual(result.vlans.map(v => v.id), [10, 20, 30]);

  const port1 = result.ports.find(p => p.number === 1);
  assert.equal(port1.pvid, 20);
  assert.deepEqual(port1.taggedVlans, []);
  assert.equal(port1.mode, 'access');
  assert.equal(port1.description, 'PC-Alice');
  assert.equal(port1.speed, '1G');
  assert.equal(port1.operStatus, 'up');

  const port2 = result.ports.find(p => p.number === 2);
  assert.equal(port2.pvid, 10);
  assert.deepEqual(port2.taggedVlans, [20, 30]);
  assert.equal(port2.mode, 'trunk');
  assert.equal(port2.description, 'Uplink-Core');
  assert.equal(port2.speed, '10G');
  assert.equal(port2.operStatus, 'up');
});

test('buildSnmpSyncDiff marks new/changed VLANs and changed ports accurately', () => {
  const switchData = {
    id: 'sw-1',
    ports: [
      { id: 'p1', number: 1, name: 'ether1', pvid: 1, taggedVlans: [], mode: 'access', description: '' },
      { id: 'p2', number: 2, name: 'ether2', pvid: 10, taggedVlans: [20], mode: 'trunk', description: 'Uplink' }
    ]
  };
  const existingVlans = [
    { id: 1, name: 'Default' },
    { id: 10, name: 'MGMT' },
    { id: 20, name: 'Office' }
  ];
  const discovered = {
    vlans: [
      { id: 10, name: 'MGMT' },
      { id: 20, name: 'OFFICE_NEW' },
      { id: 30, name: 'WIFI' }
    ],
    ports: [
      { portId: 'p1', number: 1, pvid: 20, taggedVlans: [], mode: 'access', description: 'PC-1', speed: '1G', operStatus: 'up' },
      { portId: 'p2', number: 2, pvid: 10, taggedVlans: [20], mode: 'trunk', description: 'Uplink', speed: '1G', operStatus: 'up' }
    ]
  };

  const diff = buildSnmpSyncDiff({ switchData, existingVlans, discovered });

  assert.equal(diff.vlans.find(v => v.id === 10).exists, true);
  assert.equal(diff.vlans.find(v => v.id === 10).changed, false);
  assert.equal(diff.vlans.find(v => v.id === 20).exists, true);
  assert.equal(diff.vlans.find(v => v.id === 20).changed, true);
  assert.equal(diff.vlans.find(v => v.id === 30).exists, false);
  assert.equal(diff.vlans.find(v => v.id === 30).changed, true);

  const p1 = diff.ports.find(p => p.number === 1);
  assert.equal(p1.hasChanges, true);
  assert.ok(p1.changedFields.includes('pvid'));
  assert.ok(p1.changedFields.includes('description'));

  const p2 = diff.ports.find(p => p.number === 2);
  assert.equal(p2.hasChanges, false);

  assert.equal(diff.summary.newVlans, 1);
  assert.equal(diff.summary.changedVlans, 1);
  assert.equal(diff.summary.changedPorts, 1);
});

test('pollSwitchTelemetry returns offline with empty ports (no fake simulation) when unreachable in auto mode', async () => {
  const res = await pollSwitchTelemetry({
    id: 'sw-offline-test',
    name: 'offline-sw',
    ip: '198.51.100.254', // TEST-NET-2 unroutable
    snmpEnabled: true,
    snmpMode: 'auto',
    ports: [{ id: 'p1', number: 1, name: 'ether1', enabled: true }]
  });

  assert.equal(res.online, false);
  assert.equal(res.success, false);
  assert.equal(res.source, 'offline');
  assert.deepEqual(res.ports, []);
});

test('extractVlansFromIfMib extracts l2vlan (ifType=135) VLANs for MikroTik fallback', () => {
  const ifRows = {
    1: { ifIndex: 1, ifType: 6, ifDescr: 'ether1-WAN-OTS' },
    16: { ifIndex: 16, ifType: 135, ifDescr: 'VLAN2' },
    27: { ifIndex: 27, ifType: 135, ifDescr: 'VLAN77' },
    40: { ifIndex: 40, ifType: 135, ifDescr: 'vlan-12' },
    41: { ifIndex: 41, ifType: 135, ifDescr: 'VLAN-Colorlak' },
    46: { ifIndex: 46, ifType: 209, ifDescr: 'bridge1' }
  };

  const res = extractVlansFromIfMib(ifRows);
  assert.deepEqual(res.vlans.map(v => ({ id: v.id, name: v.name })), [
    { id: 2, name: 'VLAN2' },
    { id: 12, name: 'vlan-12' },
    { id: 77, name: 'VLAN77' }
  ]);
  assert.deepEqual(res.unparsed, ['VLAN-Colorlak']);
});

test('derivePortVlanConfig preserves stored mode/pvid/taggedVlans when preservePortVlans is true', () => {
  const switchPorts = [
    { id: 'p2', number: 2, name: 'ether2', pvid: 1, taggedVlans: [3, 77], mode: 'trunk', description: '' }
  ];
  const ifRows = {
    2: { ifIndex: 2, ifType: 6, ifDescr: 'ether2-LAN-TRUNK', ifAlias: '', ifOperStatus: 1, ifHighSpeed: 1000 }
  };

  const result = derivePortVlanConfig({
    switchPorts,
    ifRows,
    preservePortVlans: true
  });

  const p2 = result.ports[0];
  assert.equal(p2.name, 'ether2-LAN-TRUNK');
  assert.equal(p2.pvid, 1);
  assert.deepEqual(p2.taggedVlans, [3, 77]);
  assert.equal(p2.mode, 'trunk');
  assert.equal(p2.operStatus, 'up');
});

test('derivePortVlanConfig matches CRS212 ether1 and sfp1..sfp10/sfpplus1 without duplication or dropping sfp1', () => {
  const switchPorts = [
    { id: 'p1', number: 1, name: 'ether1', type: 'rj45', pvid: 20, mode: 'access' },
    { id: 'p2', number: 2, name: 'sfp-sfpplus1', type: 'sfp', pvid: 10, mode: 'trunk' },
    { id: 'p3', number: 3, name: 'sfp-sfpplus2', type: 'sfp', pvid: 10, mode: 'trunk' },
    { id: 'p12', number: 12, name: 'sfp-sfpplus11', type: 'sfp', pvid: 10, mode: 'access' }
  ];
  const ifRows = {
    1: { ifIndex: 1, ifType: 6, ifDescr: 'sfp1-rmc', ifAlias: '', ifOperStatus: 1, ifHighSpeed: 1000 },
    2: { ifIndex: 2, ifType: 6, ifDescr: 'sfp2-ntc-lvg', ifAlias: '', ifOperStatus: 1, ifHighSpeed: 1000 },
    11: { ifIndex: 11, ifType: 6, ifDescr: 'sfpplus1', ifAlias: '', ifOperStatus: 2, ifHighSpeed: 0 },
    12: { ifIndex: 12, ifType: 6, ifDescr: 'ether1', ifAlias: '', ifOperStatus: 1, ifHighSpeed: 1000 }
  };

  const result = derivePortVlanConfig({ switchPorts, ifRows, preservePortVlans: true });
  assert.equal(result.ports[0].name, 'ether1');
  assert.equal(result.ports[1].name, 'sfp1-rmc');
  assert.equal(result.ports[1].description, 'rmc');
  assert.equal(result.ports[2].name, 'sfp2-ntc-lvg');
  assert.equal(result.ports[2].description, 'ntc-lvg');
  assert.equal(result.ports[3].name, 'sfpplus1');
  assert.equal(result.ports[3].operStatus, 'down');
  assert.equal(extractLabelFromIfDescr('ether2-LAN-TRUNK'), 'LAN-TRUNK');
  assert.equal(extractLabelFromIfDescr('sfp10'), '');
});

test('buildSnmpSyncDiff reports identity nameDrift when sysName differs from stored name', () => {
  const diff = buildSnmpSyncDiff({
    switchData: { name: 'sw-mikrotik-01', ports: [] },
    existingVlans: [],
    discovered: { sysName: 'SW_SFP', sysDescr: 'RouterOS CRS212-1G-10S-1S+', vlans: [], ports: [] }
  });
  assert.equal(diff.identity.nameDrift, true);
  assert.equal(diff.identity.sysName, 'SW_SFP');
  assert.equal(diff.identity.modelHint, 'RouterOS CRS212-1G-10S-1S+');
  assert.equal(diff.summary.nameDrift, true);
});
