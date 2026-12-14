/**
 * commitConfirmedService.js
 * Vendor-aware Dead-Man's Switch ("Commit Confirmed" / Auto-Rollback) for SSH CLI execution.
 * Arms a timed rollback/reload on the switch before applying risky changes, verifies reachability
 * afterwards, and cancels the timer only if management access survives.
 */

import { executeSshCommand } from './backupService.js';
import { pingHost } from './diagnostics.js';

/**
 * Generate vendor-specific command to arm a timed auto-rollback.
 */
export function generateRollbackArmCommand(vendor = '', minutes = 3) {
  const safeMinutes = Math.max(1, Math.min(30, Math.floor(Number(minutes) || 3)));
  const v = (vendor || '').toLowerCase();

  if (v.includes('mikrotik')) {
    const interval = `00:${String(safeMinutes).padStart(2, '0')}:00`;
    return [
      `/system backup save name=swb_pre_commit dont-encrypt=yes`,
      `:do { /system scheduler remove [find name="swb_rollback"] } on-error={}`,
      `/system scheduler add name="swb_rollback" interval=${interval} on-event="/system scheduler remove [find name=\\"swb_rollback\\"]; /system backup load name=swb_pre_commit password=\\"\\""`
    ].join('; ');
  }

  // SNR / Cisco / Eltex / Generic IOS-like CLI
  return `reload in ${safeMinutes}`;
}

/**
 * Generate vendor-specific command to cancel an armed auto-rollback.
 */
export function generateRollbackCancelCommand(vendor = '') {
  const v = (vendor || '').toLowerCase();
  if (v.includes('mikrotik')) {
    return `/system scheduler remove [find name="swb_rollback"]`;
  }
  return `reload cancel`;
}

/**
 * Execute SSH command(s) wrapped in Commit Confirmed safety.
 */
export async function executeWithCommitConfirmed({
  switchItem,
  command,
  sshParams = {},
  rollbackMinutes = 3,
  verifyDelayMs = 1500,
  sshExecutor = executeSshCommand,
  reachabilityChecker = pingHost,
  storage = null
}) {
  const host = sshParams.host || switchItem?.ip;
  const vendor = switchItem?.vendor || '';
  const port = sshParams.port || 22;
  const username = sshParams.username || 'admin';
  const password = sshParams.password || '';
  const timeout = sshParams.timeout || 15000;

  const armCmd = generateRollbackArmCommand(vendor, rollbackMinutes);
  const cancelCmd = generateRollbackCancelCommand(vendor);

  // 1. Arm rollback timer on switch
  const armResult = await sshExecutor({
    host, port, username, password, vendor, command: armCmd, timeout
  });

  // 2. Apply main command
  const execResult = await sshExecutor({
    host, port, username, password, vendor, command, timeout
  });

  // 3. Wait briefly for interface/VLAN convergence, then check reachability
  if (verifyDelayMs > 0) {
    await new Promise(r => setTimeout(r, verifyDelayMs));
  }

  const ping = await reachabilityChecker(host);
  const isReachable = Boolean(ping && ping.alive);

  if (isReachable) {
    // 4a. Cancel rollback timer
    let cancelResult = null;
    try {
      cancelResult = await sshExecutor({
        host, port, username, password, vendor, command: cancelCmd, timeout
      });
    } catch (cancelErr) {
      return {
        ...execResult,
        commitConfirmed: true,
        armed: true,
        confirmed: false,
        cancelError: cancelErr.message,
        armCommand: armCmd,
        cancelCommand: cancelCmd
      };
    }

    return {
      ...execResult,
      commitConfirmed: true,
      armed: true,
      confirmed: true,
      cancelled: true,
      rtt: ping.rtt ?? null,
      armOutput: armResult?.output || '',
      cancelOutput: cancelResult?.output || '',
      armCommand: armCmd,
      cancelCommand: cancelCmd
    };
  }

  // 4b. Reachability lost -> leave timer armed so switch auto-rolls back!
  if (storage && typeof storage.addAlert === 'function') {
    storage.addAlert({
      level: 'critical',
      type: 'commit_confirmed_rollback',
      switchId: switchItem?.id,
      switchName: switchItem?.name,
      title: `AUTO-ROLLBACK: Потеряна связь с ${switchItem?.name || host}`,
      message: `После применения CLI-команды узел ${host} перестал отвечать. Таймер автоотката (${rollbackMinutes} мин) оставлен активным.`,
      timestamp: new Date().toISOString()
    });
  }

  return {
    success: false,
    commitConfirmed: true,
    armed: true,
    confirmed: false,
    rollbackTriggered: true,
    rollbackMinutes,
    error: `Управление ${host} потеряно после применения изменений. Сработает автооткат через ${rollbackMinutes} мин.`,
    armCommand: armCmd,
    cancelCommand: cancelCmd,
    output: execResult?.output || ''
  };
}
