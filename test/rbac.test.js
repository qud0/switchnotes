import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  VALID_ROLES,
  normalizeRole,
  hasRequiredRole,
  sanitizeSwitchForRole,
  sanitizeSwitchesForRole
} from '../server/rbac.js';

test('VALID_ROLES defines the 4 standard roles in hierarchy order', () => {
  assert.deepEqual(VALID_ROLES, ['viewer', 'operator', 'engineer', 'admin']);
});

test('normalizeRole maps aliases and rejects unknown roles', () => {
  assert.equal(normalizeRole('admin'), 'admin');
  assert.equal(normalizeRole('engineer'), 'engineer');
  assert.equal(normalizeRole('netops'), 'engineer');
  assert.equal(normalizeRole('operator'), 'operator');
  assert.equal(normalizeRole('helpdesk'), 'operator');
  assert.equal(normalizeRole('viewer'), 'viewer');
  assert.equal(normalizeRole('auditor'), 'viewer');
  assert.equal(normalizeRole('read-only'), 'viewer');
  assert.equal(normalizeRole('unknown'), null);
  assert.equal(normalizeRole(null), null);
  assert.equal(normalizeRole(undefined), null);
});

test('hasRequiredRole enforces viewer < operator < engineer < admin hierarchy', () => {
  // Unauthenticated / invalid
  assert.equal(hasRequiredRole(null, 'viewer'), false);
  assert.equal(hasRequiredRole(undefined, 'operator'), false);
  assert.equal(hasRequiredRole('guest-invalid', 'viewer'), false);

  // Viewer (Read-Only)
  assert.equal(hasRequiredRole('viewer', 'viewer'), true);
  assert.equal(hasRequiredRole('viewer', 'operator'), false);
  assert.equal(hasRequiredRole('viewer', 'engineer'), false);
  assert.equal(hasRequiredRole('viewer', 'admin'), false);

  // Operator (Helpdesk)
  assert.equal(hasRequiredRole('operator', 'viewer'), true);
  assert.equal(hasRequiredRole('operator', 'operator'), true);
  assert.equal(hasRequiredRole('operator', 'engineer'), false);
  assert.equal(hasRequiredRole('operator', 'admin'), false);

  // Engineer (NetOps)
  assert.equal(hasRequiredRole('engineer', 'viewer'), true);
  assert.equal(hasRequiredRole('engineer', 'operator'), true);
  assert.equal(hasRequiredRole('engineer', 'engineer'), true);
  assert.equal(hasRequiredRole('engineer', 'admin'), false);

  // Admin
  assert.equal(hasRequiredRole('admin', 'viewer'), true);
  assert.equal(hasRequiredRole('admin', 'operator'), true);
  assert.equal(hasRequiredRole('admin', 'engineer'), true);
  assert.equal(hasRequiredRole('admin', 'admin'), true);
});

test('sanitizeSwitchForRole protects equipment secrets by role', () => {
  const rawSwitch = {
    id: 'sw-1',
    name: 'sw-core',
    ip: '192.168.10.1',
    snmpCommunity: 'secret-ro',
    snmpWriteCommunity: 'secret-rw',
    snmpV3AuthKey: 'auth-key-123',
    snmpV3PrivKey: 'priv-key-456',
    sshPassword: 'ssh-password',
    sshPrivateKey: '-----BEGIN KEY-----'
  };

  // Admin sees full secrets
  const forAdmin = sanitizeSwitchForRole(rawSwitch, 'admin');
  assert.equal(forAdmin.snmpCommunity, 'secret-ro');
  assert.equal(forAdmin.snmpWriteCommunity, 'secret-rw');
  assert.equal(forAdmin.sshPassword, 'ssh-password');

  // Engineer sees masked SNMP strings, SSH/v3 keys stripped
  const forEng = sanitizeSwitchForRole(rawSwitch, 'engineer');
  assert.equal(forEng.snmpCommunity, '••••••');
  assert.equal(forEng.snmpWriteCommunity, '••••••');
  assert.equal(forEng.snmpV3AuthKey, undefined);
  assert.equal(forEng.snmpV3PrivKey, undefined);
  assert.equal(forEng.sshPassword, undefined);
  assert.equal(forEng.sshPrivateKey, undefined);

  // Operator & Viewer & unauthenticated get zero secrets
  for (const r of ['operator', 'viewer', null]) {
    const out = sanitizeSwitchForRole(rawSwitch, r);
    assert.equal(out.name, 'sw-core');
    assert.equal(out.ip, '192.168.10.1');
    assert.equal(out.snmpCommunity, undefined);
    assert.equal(out.snmpWriteCommunity, undefined);
    assert.equal(out.snmpV3AuthKey, undefined);
    assert.equal(out.snmpV3PrivKey, undefined);
    assert.equal(out.sshPassword, undefined);
    assert.equal(out.sshPrivateKey, undefined);
  }

  // Batch helper
  const list = sanitizeSwitchesForRole([rawSwitch], 'viewer');
  assert.equal(list.length, 1);
  assert.equal(list[0].snmpCommunity, undefined);
});
