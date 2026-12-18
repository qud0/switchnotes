/**
 * Unified RBAC role hierarchy and equipment secret sanitization.
 * Hierarchy: viewer (1) < operator (2) < engineer (3) < admin (4)
 */

export const VALID_ROLES = ['viewer', 'operator', 'engineer', 'admin'];

export const ROLE_LEVEL = {
  viewer: 1,
  operator: 2,
  engineer: 3,
  admin: 4
};

const SECRET_FIELDS = [
  'snmpCommunity',
  'snmpWriteCommunity',
  'snmpV3AuthKey',
  'snmpV3PrivKey',
  'sshPassword',
  'sshPrivateKey',
  'sshPassphrase',
  'password',
  'apiKey',
  'apiSecret',
  'token'
];

export function normalizeRole(role) {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'auditor' || r === 'read-only' || r === 'readonly') return 'viewer';
  if (r === 'helpdesk') return 'operator';
  if (r === 'netops') return 'engineer';
  return ROLE_LEVEL[r] ? r : null;
}

/**
 * Check whether userRole meets any of the requiredRoles (or higher in hierarchy).
 */
export function hasRequiredRole(userRole, ...requiredRoles) {
  const actual = normalizeRole(userRole);
  if (!actual) return false;
  if (actual === 'admin') return true;
  if (!requiredRoles || requiredRoles.length === 0) return true;
  const userLevel = ROLE_LEVEL[actual];
  return requiredRoles.some(reqRole => {
    const target = normalizeRole(reqRole);
    return Boolean(target && userLevel >= ROLE_LEVEL[target]);
  });
}

/**
 * Mask/strip sensitive credentials from switch objects for non-admin roles.
 */
export function sanitizeSwitchForRole(switchObj, userRole) {
  if (!switchObj || typeof switchObj !== 'object') return switchObj;
  const role = normalizeRole(userRole);
  if (role === 'admin') return switchObj;

  const copy = { ...switchObj };
  const isEngineer = role === 'engineer';

  for (const field of SECRET_FIELDS) {
    if (copy[field] !== undefined && copy[field] !== null && copy[field] !== '') {
      if (isEngineer && (field === 'snmpCommunity' || field === 'snmpWriteCommunity')) {
        copy[field] = '••••••';
      } else {
        delete copy[field];
      }
    }
  }

  return copy;
}

export function sanitizeSwitchesForRole(list, userRole) {
  if (!Array.isArray(list)) return [];
  return list.map(sw => sanitizeSwitchForRole(sw, userRole));
}
