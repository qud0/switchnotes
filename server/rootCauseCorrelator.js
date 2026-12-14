/**
 * rootCauseCorrelator.js
 * Graph-based Root Cause Correlation for cascading switch/uplink outages.
 * Suppresses downstream "Switch Down" alert storms when an upstream core/distribution
 * switch or uplink port fails.
 */

/**
 * Determine root/core anchor switches in the topology.
 */
function findCoreAnchors(switches = [], telemetryMap = new Map()) {
  const explicitCore = switches.filter(s =>
    s.role === 'core' ||
    (s.name || '').toLowerCase().includes('core') ||
    telemetryMap.get(s.id)?.stp?.isRootBridge
  );
  if (explicitCore.length > 0) return explicitCore.map(s => s.id);
  return switches.length > 0 ? [switches[0].id] : [];
}

/**
 * Build bidirectional adjacency list from switch port links.
 */
function buildAdjacency(switches = []) {
  const adj = new Map();
  for (const sw of switches) {
    adj.set(sw.id, []);
  }
  for (const sw of switches) {
    for (const p of sw.ports || []) {
      if (!p.linkedSwitchId || !adj.has(p.linkedSwitchId)) continue;
      adj.get(sw.id).push({
        neighborId: p.linkedSwitchId,
        localPortNumber: p.number,
        localPortName: p.name,
        remotePortId: p.linkedPortId
      });
      // Ensure reverse edge exists even if link was documented one-way
      const rev = adj.get(p.linkedSwitchId);
      if (!rev.some(e => e.neighborId === sw.id && e.remotePortId === p.id)) {
        rev.push({
          neighborId: sw.id,
          localPortNumber: null,
          localPortName: null,
          remotePortId: p.id
        });
      }
    }
  }
  return adj;
}

/**
 * Check if a link from `fromId` to `toId` is physically up according to telemetry.
 */
function isLinkUp(fromId, edge, telemetryMap) {
  const tel = telemetryMap.get(fromId);
  if (!tel || !tel.ports || edge.localPortNumber == null) return true;
  const portTel = tel.ports.find(p => p.number === edge.localPortNumber);
  return !portTel || portTel.operStatus !== 'down';
}

/**
 * Correlate newly offline switches against the topology graph.
 *
 * @param {Array} switches
 * @param {Map<string, boolean>} onlineMap - switchId -> isOnline
 * @param {Map<string, Object>} telemetryMap - switchId -> latest telemetry
 * @param {Array<Object>} newlyDownSwitches - switches that just transitioned online -> offline
 * @returns {{ rootCauses: Array, suppressedSwitchIds: Set<string>, standaloneDownIds: Set<string> }}
 */
export function correlateOutages(switches = [], onlineMap = new Map(), telemetryMap = new Map(), newlyDownSwitches = []) {
  const switchMap = new Map(switches.map(s => [s.id, s]));
  const adj = buildAdjacency(switches);
  const anchors = findCoreAnchors(switches, telemetryMap);

  // BFS from online anchors through online switches and up links to find all reachable switches
  const reachable = new Set();
  const queue = [];
  for (const anchorId of anchors) {
    if (onlineMap.get(anchorId) !== false) {
      reachable.add(anchorId);
      queue.push(anchorId);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift();
    for (const edge of adj.get(cur) || []) {
      if (reachable.has(edge.neighborId)) continue;
      if (onlineMap.get(edge.neighborId) === false) continue;
      if (!isLinkUp(cur, edge, telemetryMap)) continue;
      reachable.add(edge.neighborId);
      queue.push(edge.neighborId);
    }
  }

  // BFS from anchors ignoring online/link state to assign topological depth (distance from core)
  const depth = new Map();
  const depthQueue = [];
  for (const anchorId of anchors) {
    depth.set(anchorId, 0);
    depthQueue.push(anchorId);
  }
  while (depthQueue.length > 0) {
    const cur = depthQueue.shift();
    const curD = depth.get(cur);
    for (const edge of adj.get(cur) || []) {
      if (!depth.has(edge.neighborId)) {
        depth.set(edge.neighborId, curD + 1);
        depthQueue.push(edge.neighborId);
      }
    }
  }

  const newlyDownIds = new Set(newlyDownSwitches.map(s => s.id));
  const offlineIds = new Set(
    switches.filter(s => onlineMap.get(s.id) === false).map(s => s.id)
  );

  // For each offline switch, find its shallowest offline upstream parent (if any)
  const parentCutMap = new Map(); // rootId -> Set<victimId>
  const suppressedSwitchIds = new Set();

  for (const downId of offlineIds) {
    if (anchors.includes(downId)) continue;
    const myDepth = depth.get(downId);
    if (myDepth === undefined) continue;

    // Look for an immediate neighbor closer to core that is ALSO offline
    const neighbors = adj.get(downId) || [];
    const offlineParent = neighbors
      .filter(e => offlineIds.has(e.neighborId) && (depth.get(e.neighborId) ?? Infinity) < myDepth)
      .sort((a, b) => (depth.get(a.neighborId) ?? 0) - (depth.get(b.neighborId) ?? 0))[0];

    if (offlineParent) {
      // Walk up to the highest offline ancestor
      let rootId = offlineParent.neighborId;
      const visited = new Set([downId, rootId]);
      while (true) {
        const rDepth = depth.get(rootId) ?? 0;
        const higher = (adj.get(rootId) || []).find(
          e => !visited.has(e.neighborId) && offlineIds.has(e.neighborId) && (depth.get(e.neighborId) ?? Infinity) < rDepth
        );
        if (!higher) break;
        rootId = higher.neighborId;
        visited.add(rootId);
      }

      if (!parentCutMap.has(rootId)) parentCutMap.set(rootId, new Set());
      parentCutMap.get(rootId).add(downId);
      suppressedSwitchIds.add(downId);
    }
  }

  const rootCauses = [];
  for (const [rootId, victims] of parentCutMap.entries()) {
    const rootSw = switchMap.get(rootId);
    if (!rootSw) continue;
    const affectedSwitches = Array.from(victims)
      .map(id => switchMap.get(id))
      .filter(Boolean);

    // Only emit new root-cause alert if either root or any victim just went down
    const hasNewTransition = newlyDownIds.has(rootId) || affectedSwitches.some(s => newlyDownIds.has(s.id));
    if (!hasNewTransition) continue;

    rootCauses.push({
      switchId: rootId,
      switchName: rootSw.name,
      switchIp: rootSw.ip || '',
      affectedSwitchIds: affectedSwitches.map(s => s.id),
      affectedSwitchNames: affectedSwitches.map(s => s.name),
      affectedCount: affectedSwitches.length
    });
  }

  // Standalone down switches: newly down, not suppressed by an offline parent, and not already covered as a multi-node rootCause
  const rootCauseIds = new Set(rootCauses.map(r => r.switchId));
  const standaloneDownIds = new Set(
    newlyDownSwitches
      .map(s => s.id)
      .filter(id => !suppressedSwitchIds.has(id) && !rootCauseIds.has(id))
  );

  return {
    rootCauses,
    suppressedSwitchIds,
    standaloneDownIds
  };
}
