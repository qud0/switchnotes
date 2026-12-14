import test from 'node:test';
import assert from 'node:assert/strict';

import { parseStpBridgeId, parseMacBuffer } from '../server/snmpPoller.js';
import { parseSyslogMessage } from '../server/eventPulseParser.js';
import { correlateOutages } from '../server/rootCauseCorrelator.js';
import {
  generateRollbackArmCommand,
  generateRollbackCancelCommand,
  executeWithCommitConfirmed
} from '../server/commitConfirmedService.js';

test('parseStpBridgeId decodes 8-byte BRIDGE-MIB BridgeId buffer', () => {
  const buf = Buffer.from([0x10, 0x00, 0xb8, 0x69, 0xf4, 0x01, 0x22, 0x33]); // priority 4096
  const parsed = parseStpBridgeId(buf);
  assert.equal(parsed.priority, 4096);
  assert.equal(parsed.mac, 'B8:69:F4:01:22:33');
});

test('parseMacBuffer formats 6-byte MAC buffer', () => {
  const buf = Buffer.from([0xf8, 0xf0, 0x82, 0x11, 0x44, 0x55]);
  assert.equal(parseMacBuffer(buf), 'F8:F0:82:11:44:55');
});

test('parseSyslogMessage parses SNR and MikroTik STP root change events', () => {
  const snr = parseSyslogMessage('%STP-5-ROOT_CHANGE: New root bridge 0011.2233.4455', '192.168.10.10');
  assert.equal(snr.type, 'stp_root_change');
  assert.equal(snr.severity, 'critical');

  const mt = parseSyslogMessage('stp,warning root bridge changed to B8:69:F4:01:22:33', '192.168.10.1');
  assert.equal(mt.type, 'stp_root_change');
  assert.equal(mt.severity, 'critical');
});

test('correlateOutages suppresses downstream switch_down alerts when parent distribution switch fails', () => {
  const switches = [
    {
      id: 'sw-core',
      name: 'sw-core',
      role: 'core',
      ip: '192.168.10.1',
      ports: [{ id: 'p1', number: 1, linkedSwitchId: 'sw-dist', linkedPortId: 'p24' }]
    },
    {
      id: 'sw-dist',
      name: 'sw-dist',
      role: 'distribution',
      ip: '192.168.10.10',
      ports: [
        { id: 'p24', number: 24, linkedSwitchId: 'sw-core', linkedPortId: 'p1' },
        { id: 'p1', number: 1, linkedSwitchId: 'sw-acc-1', linkedPortId: 'p24' },
        { id: 'p2', number: 2, linkedSwitchId: 'sw-acc-2', linkedPortId: 'p24' }
      ]
    },
    {
      id: 'sw-acc-1',
      name: 'sw-acc-1',
      role: 'access',
      ip: '192.168.10.20',
      ports: [{ id: 'p24', number: 24, linkedSwitchId: 'sw-dist', linkedPortId: 'p1' }]
    },
    {
      id: 'sw-acc-2',
      name: 'sw-acc-2',
      role: 'access',
      ip: '192.168.10.21',
      ports: [{ id: 'p24', number: 24, linkedSwitchId: 'sw-dist', linkedPortId: 'p2' }]
    }
  ];

  const onlineMap = new Map([
    ['sw-core', true],
    ['sw-dist', false],
    ['sw-acc-1', false],
    ['sw-acc-2', false]
  ]);

  const newlyDown = [switches[1], switches[2], switches[3]];
  const res = correlateOutages(switches, onlineMap, new Map(), newlyDown);

  assert.equal(res.rootCauses.length, 1);
  assert.equal(res.rootCauses[0].switchId, 'sw-dist');
  assert.equal(res.rootCauses[0].affectedCount, 2);
  assert.equal(res.suppressedSwitchIds.has('sw-acc-1'), true);
  assert.equal(res.suppressedSwitchIds.has('sw-acc-2'), true);
  assert.equal(res.standaloneDownIds.size, 0);
});

test('commitConfirmedService generates vendor commands and cancels timer when reachable', async () => {
  assert.match(generateRollbackArmCommand('MikroTik', 3), /\/system scheduler add/);
  assert.equal(generateRollbackCancelCommand('MikroTik'), '/system scheduler remove [find name="swb_rollback"]');
  assert.equal(generateRollbackArmCommand('SNR', 5), 'reload in 5');
  assert.equal(generateRollbackCancelCommand('SNR'), 'reload cancel');

  const commands = [];
  const res = await executeWithCommitConfirmed({
    switchItem: { id: 'sw-1', name: 'sw-dist', vendor: 'SNR', ip: '192.168.10.10' },
    command: 'vlan 50',
    rollbackMinutes: 3,
    verifyDelayMs: 0,
    sshExecutor: async ({ command }) => {
      commands.push(command);
      return { success: true, output: `OK: ${command}` };
    },
    reachabilityChecker: async () => ({ alive: true, rtt: 2 })
  });

  assert.equal(res.success, true);
  assert.equal(res.confirmed, true);
  assert.equal(res.cancelled, true);
  assert.deepEqual(commands, ['reload in 3', 'vlan 50', 'reload cancel']);
});

test('commitConfirmedService leaves rollback armed and raises alert when switch becomes unreachable', async () => {
  const commands = [];
  const alerts = [];
  const res = await executeWithCommitConfirmed({
    switchItem: { id: 'sw-1', name: 'sw-dist', vendor: 'SNR', ip: '192.168.10.10' },
    command: 'no interface vlan 10',
    rollbackMinutes: 3,
    verifyDelayMs: 0,
    sshExecutor: async ({ command }) => {
      commands.push(command);
      return { success: true, output: 'applied' };
    },
    reachabilityChecker: async () => ({ alive: false }),
    storage: { addAlert: (a) => alerts.push(a) }
  });

  assert.equal(res.success, false);
  assert.equal(res.rollbackTriggered, true);
  assert.deepEqual(commands, ['reload in 3', 'no interface vlan 10']);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].type, 'commit_confirmed_rollback');
});
