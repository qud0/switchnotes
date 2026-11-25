import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ipToLong,
  isSameSubnet,
  createLabNode,
  createLabLink,
  simulatePing,
  verifyLabSolution,
  PRESET_LABS
} from '../src/utils/networkSimulatorEngine.js';

test('isSameSubnet accurately checks IPv4 subnet boundaries', () => {
  assert.equal(isSameSubnet('192.168.1.10', '192.168.1.50', '255.255.255.0'), true);
  assert.equal(isSameSubnet('192.168.1.10', '192.168.2.10', '255.255.255.0'), false);
  assert.equal(isSameSubnet('10.0.0.5', '10.0.0.250', '24'), true);
  assert.equal(isSameSubnet('10.0.0.5', '10.0.1.5', '/24'), false);
  assert.equal(isSameSubnet('172.16.0.1', '172.16.255.254', '255.255.0.0'), true);
});

test('createLabNode creates consistent node objects for PC, Switch and Router', () => {
  const pc = createLabNode({ type: 'pc', name: 'Workstation-1', ip: '10.10.10.5' });
  assert.equal(pc.type, 'pc');
  assert.equal(pc.name, 'Workstation-1');
  assert.equal(pc.ip, '10.10.10.5');
  assert.ok(pc.id);

  const sw = createLabNode({ type: 'switch', name: 'Core-SW' });
  assert.equal(sw.type, 'switch');
  assert.equal(sw.ports.length, 8);
  assert.equal(sw.ports[0].mode, 'access');

  const router = createLabNode({ type: 'router', name: 'Border-Router' });
  assert.equal(router.type, 'router');
  assert.ok(router.interfaces.length >= 2);
});

test('simulatePing succeeds between two hosts in the same VLAN on one switch', () => {
  const pc1 = createLabNode({ id: 'pc-1', type: 'pc', ip: '192.168.1.10', mask: '255.255.255.0' });
  const pc2 = createLabNode({ id: 'pc-2', type: 'pc', ip: '192.168.1.20', mask: '255.255.255.0' });
  const sw = createLabNode({
    id: 'sw-1',
    type: 'switch',
    ports: [
      { id: 'p1', number: 1, mode: 'access', pvid: 10, allowedVlans: [10] },
      { id: 'p2', number: 2, mode: 'access', pvid: 10, allowedVlans: [10] }
    ]
  });

  const links = [
    createLabLink({ sourceNodeId: 'pc-1', sourcePortId: 'eth0', targetNodeId: 'sw-1', targetPortId: 'p1' }),
    createLabLink({ sourceNodeId: 'pc-2', sourcePortId: 'eth0', targetNodeId: 'sw-1', targetPortId: 'p2' })
  ];

  const result = simulatePing({
    sourceNodeId: 'pc-1',
    targetNodeId: 'pc-2',
    nodes: [pc1, pc2, sw],
    links
  });

  assert.equal(result.success, true);
  assert.equal(result.status, 'SUCCESS');
  assert.ok(result.hops.length >= 2);
  assert.ok(result.summary.includes('192.168.1.10'));
});

test('simulatePing drops packet when target host is in a different isolated VLAN on access port', () => {
  const pc1 = createLabNode({ id: 'pc-1', type: 'pc', ip: '192.168.1.10', mask: '255.255.255.0' });
  const pc2 = createLabNode({ id: 'pc-2', type: 'pc', ip: '192.168.1.20', mask: '255.255.255.0' });
  const sw = createLabNode({
    id: 'sw-1',
    type: 'switch',
    ports: [
      { id: 'p1', number: 1, mode: 'access', pvid: 10, allowedVlans: [10] },
      { id: 'p2', number: 2, mode: 'access', pvid: 20, allowedVlans: [20] } // Different VLAN!
    ]
  });

  const links = [
    createLabLink({ sourceNodeId: 'pc-1', targetNodeId: 'sw-1', targetPortId: 'p1' }),
    createLabLink({ sourceNodeId: 'pc-2', targetNodeId: 'sw-1', targetPortId: 'p2' })
  ];

  const result = simulatePing({
    sourceNodeId: 'pc-1',
    targetNodeId: 'pc-2',
    nodes: [pc1, pc2, sw],
    links
  });

  assert.equal(result.success, false);
  assert.equal(result.status, 'ERR_PACKET_DROPPED');
  assert.ok(result.summary.includes('VLAN'));
});

test('simulatePing drops packet on inter-switch trunk when VLAN is not in Allowed VLANs', () => {
  const pc1 = createLabNode({ id: 'pc-1', type: 'pc', ip: '10.0.10.5', mask: '255.255.255.0' });
  const pc2 = createLabNode({ id: 'pc-2', type: 'pc', ip: '10.0.10.6', mask: '255.255.255.0' });

  const sw1 = createLabNode({
    id: 'sw-1',
    type: 'switch',
    ports: [
      { id: 'p1', number: 1, mode: 'access', pvid: 10 },
      { id: 'p8', number: 8, mode: 'trunk', allowedVlans: [1, 20] } // VLAN 10 is missing!
    ]
  });

  const sw2 = createLabNode({
    id: 'sw-2',
    type: 'switch',
    ports: [
      { id: 'p1', number: 1, mode: 'access', pvid: 10 },
      { id: 'p8', number: 8, mode: 'trunk', allowedVlans: [1, 10, 20] }
    ]
  });

  const links = [
    createLabLink({ sourceNodeId: 'pc-1', targetNodeId: 'sw-1', targetPortId: 'p1' }),
    createLabLink({ sourceNodeId: 'sw-1', sourcePortId: 'p8', targetNodeId: 'sw-2', targetPortId: 'p8' }),
    createLabLink({ sourceNodeId: 'sw-2', sourcePortId: 'p1', targetNodeId: 'pc-2', targetPortId: 'eth0' })
  ];

  const result = simulatePing({
    sourceNodeId: 'pc-1',
    targetNodeId: 'pc-2',
    nodes: [pc1, pc2, sw1, sw2],
    links
  });

  assert.equal(result.success, false);
  assert.equal(result.status, 'ERR_PACKET_DROPPED');
  assert.ok(result.summary.includes('Allowed VLANs') || result.summary.includes('VLAN 10'));
});

test('simulatePing fails with ERR_NO_GATEWAY when target is in different subnet and gateway missing', () => {
  const pc1 = createLabNode({ id: 'pc-1', type: 'pc', ip: '192.168.10.15', mask: '255.255.255.0', gateway: '' });
  const pc2 = createLabNode({ id: 'pc-2', type: 'pc', ip: '192.168.20.15', mask: '255.255.255.0' });

  const result = simulatePing({
    sourceNodeId: 'pc-1',
    targetNodeId: 'pc-2',
    nodes: [pc1, pc2],
    links: []
  });

  assert.equal(result.success, false);
  assert.equal(result.status, 'ERR_NO_GATEWAY');
  assert.ok(result.summary.includes('шлюз'));
});

test('simulatePing routes Inter-VLAN traffic through L3 router with default gateways', () => {
  const pc = createLabNode({ id: 'pc-1', type: 'pc', ip: '192.168.10.5', mask: '255.255.255.0', gateway: '192.168.10.1' });
  const srv = createLabNode({ id: 'srv-1', type: 'server', ip: '192.168.20.100', mask: '255.255.255.0', gateway: '192.168.20.1' });

  const sw = createLabNode({
    id: 'sw-1',
    type: 'switch',
    ports: [
      { id: 'p1', number: 1, mode: 'access', pvid: 10 },
      { id: 'p2', number: 2, mode: 'access', pvid: 20 },
      { id: 'p8', number: 8, mode: 'trunk', allowedVlans: [10, 20] }
    ]
  });

  const router = createLabNode({
    id: 'r-1',
    type: 'router',
    interfaces: [
      { id: 'if-1', vlanId: 10, ip: '192.168.10.1', mask: '255.255.255.0' },
      { id: 'if-2', vlanId: 20, ip: '192.168.20.1', mask: '255.255.255.0' }
    ]
  });

  const links = [
    createLabLink({ sourceNodeId: 'pc-1', targetNodeId: 'sw-1', targetPortId: 'p1' }),
    createLabLink({ sourceNodeId: 'sw-1', sourcePortId: 'p8', targetNodeId: 'r-1', targetPortId: 'eth0' }),
    createLabLink({ sourceNodeId: 'sw-1', sourcePortId: 'p2', targetNodeId: 'srv-1', targetPortId: 'eth0' })
  ];

  const result = simulatePing({
    sourceNodeId: 'pc-1',
    targetNodeId: 'srv-1',
    nodes: [pc, srv, sw, router],
    links
  });

  assert.equal(result.success, true);
  assert.equal(result.status, 'SUCCESS');
});

test('PRESET_LABS has 4 valid labs with initial nodes and links', () => {
  assert.equal(PRESET_LABS.length, 4);
  PRESET_LABS.forEach(lab => {
    assert.ok(lab.id);
    assert.ok(lab.title);
    assert.ok(lab.initialNodes.length > 0);
    assert.ok(lab.initialLinks.length > 0);
  });
});

test('verifyLabSolution identifies unfinished and finished states for Lab 1', () => {
  const lab = PRESET_LABS[0];
  // Initially pc-2 has empty IP
  const unfinRes = verifyLabSolution(lab.id, { nodes: lab.initialNodes, links: lab.initialLinks });
  assert.equal(unfinRes.solved, false);

  // Now trainee sets IP on PC-2
  const fixedNodes = lab.initialNodes.map(n => {
    if (n.id === 'pc-2') {
      return { ...n, ip: '192.168.1.20' };
    }
    return n;
  });

  const finRes = verifyLabSolution(lab.id, { nodes: fixedNodes, links: lab.initialLinks });
  assert.equal(finRes.solved, true);
  assert.ok(finRes.feedback.includes('Отлично'));
});

test('EXAM_INCIDENTS catalog defines 4 troubleshooting incidents with hints and broken states', async () => {
  const { EXAM_INCIDENTS, generateIncident, verifyIncidentSolution, calculateExamScore } = await import('../src/utils/networkSimulatorEngine.js');

  assert.equal(EXAM_INCIDENTS.length, 4);

  EXAM_INCIDENTS.forEach(inc => {
    assert.ok(inc.id);
    assert.ok(inc.title);
    assert.ok(inc.symptom);
    assert.equal(inc.hints.length, 3);
  });

  // Incident 1: Access VLAN mismatch
  const inc1 = generateIncident('inc-1-pvid');
  const brokenRes1 = verifyIncidentSolution('inc-1-pvid', { nodes: inc1.nodes, links: inc1.links });
  assert.equal(brokenRes1.solved, false);

  // Fix incident 1: set PVID 10 on port 1 of SW-1
  const fixedNodes1 = inc1.nodes.map(n => {
    if (n.id === 'sw-access') {
      return {
        ...n,
        ports: n.ports.map(p => (p.id === 'p1' ? { ...p, pvid: 10 } : p))
      };
    }
    return n;
  });
  const fixedRes1 = verifyIncidentSolution('inc-1-pvid', { nodes: fixedNodes1, links: inc1.links });
  assert.equal(fixedRes1.solved, true);

  // Incident 3: Gateway misconfiguration
  const inc3 = generateIncident('inc-3-gateway');
  const brokenRes3 = verifyIncidentSolution('inc-3-gateway', { nodes: inc3.nodes, links: inc3.links });
  assert.equal(brokenRes3.solved, false);

  // Fix incident 3: set correct gateway 192.168.20.1 on srv-db
  const fixedNodes3 = inc3.nodes.map(n => {
    if (n.id === 'srv-db') {
      return { ...n, gateway: '192.168.20.1' };
    }
    return n;
  });
  const fixedRes3 = verifyIncidentSolution('inc-3-gateway', { nodes: fixedNodes3, links: inc3.links });
  assert.equal(fixedRes3.solved, true);

  // Score calculation
  const score100 = calculateExamScore({ timeSpentSeconds: 120, hintsUsed: [] });
  assert.equal(score100.score, 100);
  assert.equal(score100.grade, 'MASTER');

  const scoreWithHints = calculateExamScore({ timeSpentSeconds: 300, hintsUsed: [1, 2] });
  // -10 time (300s > 180s), -5 hint 1, -10 hint 2 = 75
  assert.equal(scoreWithHints.score, 75);
});

test('Router-on-a-Stick: simulatePing validates 802.1Q subinterface tag and admin status', () => {
  const pc1 = createLabNode({ id: 'pc-1', type: 'pc', ip: '192.168.10.15', mask: '255.255.255.0', gateway: '192.168.10.1' });
  const pc2 = createLabNode({ id: 'pc-2', type: 'pc', ip: '192.168.20.25', mask: '255.255.255.0', gateway: '192.168.20.1' });
  
  const sw = createLabNode({
    id: 'sw-1',
    type: 'switch',
    ports: [
      { id: 'p1', number: 1, mode: 'access', pvid: 10, allowedVlans: [10] },
      { id: 'p2', number: 2, mode: 'access', pvid: 20, allowedVlans: [20] },
      { id: 'p8', number: 8, mode: 'trunk', pvid: 1, allowedVlans: [1, 10, 20] }
    ]
  });

  const router = createLabNode({
    id: 'r-gw',
    type: 'router',
    interfaces: [
      { id: 'sub-10', name: 'eth0.10', physicalPort: 'eth0', vlanId: 10, ip: '192.168.10.1', mask: '255.255.255.0', adminStatus: 'up' },
      { id: 'sub-20', name: 'eth0.20', physicalPort: 'eth0', vlanId: 20, ip: '192.168.20.1', mask: '255.255.255.0', adminStatus: 'up' }
    ]
  });

  const links = [
    createLabLink({ id: 'lnk-1', sourceNodeId: 'pc-1', targetNodeId: 'sw-1', targetPortId: 'p1' }),
    createLabLink({ id: 'lnk-2', sourceNodeId: 'pc-2', targetNodeId: 'sw-1', targetPortId: 'p2' }),
    createLabLink({ id: 'lnk-trunk', sourceNodeId: 'sw-1', sourcePortId: 'p8', targetNodeId: 'r-gw', targetPortId: 'eth0' })
  ];

  // 1. Success case: both subinterfaces UP and matching 802.1Q tags
  const resSuccess = simulatePing({ sourceNodeId: 'pc-1', targetNodeId: 'pc-2', nodes: [pc1, pc2, sw, router], links });
  assert.equal(resSuccess.success, true);
  assert.equal(resSuccess.status, 'SUCCESS');

  // 2. Failure case: subinterface eth0.20 is Admin Down
  const routerDown = {
    ...router,
    interfaces: router.interfaces.map(itf => itf.id === 'sub-20' ? { ...itf, adminStatus: 'down' } : itf)
  };
  const resDown = simulatePing({ sourceNodeId: 'pc-1', targetNodeId: 'pc-2', nodes: [pc1, pc2, sw, routerDown], links });
  assert.equal(resDown.success, false);
  assert.ok(resDown.summary.includes('Admin Down') || resDown.hops.some(h => h.errorReason?.includes('Admin Down')));

  // 3. Failure case: subinterface eth0.10 has mismatched 802.1Q tag 99
  const routerWrongTag = {
    ...router,
    interfaces: router.interfaces.map(itf => itf.id === 'sub-10' ? { ...itf, vlanId: 99 } : itf)
  };
  const resWrongTag = simulatePing({ sourceNodeId: 'pc-1', targetNodeId: 'pc-2', nodes: [pc1, pc2, sw, routerWrongTag], links });
  assert.equal(resWrongTag.success, false);
  assert.ok(resWrongTag.summary.includes('тег') || resWrongTag.summary.includes('субинтерфейс') || resWrongTag.hops.some(h => h.errorReason?.includes('tag') || h.errorReason?.includes('subinterface')));
});

test('AI Duel Catalog: generates 4 sabotaged rounds and verifies solutions', async () => {
  const {
    AI_DUEL_ROUNDS,
    generateAiDuelRound,
    verifyAiDuelSolution,
    calculateAiDuelScore
  } = await import('../src/utils/networkSimulatorEngine.js');

  assert.equal(Array.isArray(AI_DUEL_ROUNDS), true);
  assert.equal(AI_DUEL_ROUNDS.length, 4);

  // Round 0 (Trunk Sabotage)
  const round0 = generateAiDuelRound(0);
  assert.equal(round0.id, 'duel-1-trunk');
  const initialRes0 = verifyAiDuelSolution(0, { nodes: round0.nodes, links: round0.links });
  assert.equal(initialRes0.solved, false);

  // Fix Round 0: add VLAN 20 to trunk allowedVlans on sw-access:p8
  const fixedNodes0 = round0.nodes.map(n => {
    if (n.id === 'sw-access') {
      return {
        ...n,
        ports: n.ports.map(p => (p.id === 'p8' ? { ...p, allowedVlans: [1, 10, 20] } : p))
      };
    }
    return n;
  });
  const fixedRes0 = verifyAiDuelSolution(0, { nodes: fixedNodes0, links: round0.links });
  assert.equal(fixedRes0.solved, true);

  // Round 1 (802.1Q Encapsulation Mismatch)
  const round1 = generateAiDuelRound(1);
  assert.equal(round1.id, 'duel-2-encap');
  const initialRes1 = verifyAiDuelSolution(1, { nodes: round1.nodes, links: round1.links });
  assert.equal(initialRes1.solved, false);

  // Fix Round 1: set vlanId to 10 on sub-10
  const fixedNodes1 = round1.nodes.map(n => {
    if (n.id === 'r-gw') {
      return {
        ...n,
        interfaces: n.interfaces.map(itf => (itf.id === 'sub-10' ? { ...itf, vlanId: 10 } : itf))
      };
    }
    return n;
  });
  const fixedRes1 = verifyAiDuelSolution(1, { nodes: fixedNodes1, links: round1.links });
  assert.equal(fixedRes1.solved, true);

  // Round 2 (Admin Down & IP Drift)
  const round2 = generateAiDuelRound(2);
  assert.equal(round2.id, 'duel-3-admin-ip');
  const initialRes2 = verifyAiDuelSolution(2, { nodes: round2.nodes, links: round2.links });
  assert.equal(initialRes2.solved, false);

  // Fix Round 2: set adminStatus: 'up' and ip: '192.168.20.1' on sub-20
  const fixedNodes2 = round2.nodes.map(n => {
    if (n.id === 'r-gw') {
      return {
        ...n,
        interfaces: n.interfaces.map(itf => (itf.id === 'sub-20' ? { ...itf, adminStatus: 'up', ip: '192.168.20.1' } : itf))
      };
    }
    return n;
  });
  const fixedRes2 = verifyAiDuelSolution(2, { nodes: fixedNodes2, links: round2.links });
  assert.equal(fixedRes2.solved, true);

  // Round 3 (Cable Severance)
  const round3 = generateAiDuelRound(3);
  assert.equal(round3.id, 'duel-4-cable');
  const initialRes3 = verifyAiDuelSolution(3, { nodes: round3.nodes, links: round3.links });
  assert.equal(initialRes3.solved, false);

  // Fix Round 3: add missing trunk link from sw-access:p8 to r-gw:eth0
  const { createLabLink } = await import('../src/utils/networkSimulatorEngine.js');
  const fixedLinks3 = [
    ...round3.links,
    createLabLink({ id: 'lnk-trunk', sourceNodeId: 'sw-access', sourcePortId: 'p8', targetNodeId: 'r-gw', targetPortId: 'eth0' })
  ];
  const fixedRes3 = verifyAiDuelSolution(3, { nodes: round3.nodes, links: fixedLinks3 });
  assert.equal(fixedRes3.solved, true);

  // Scoring verification
  const scoreResult = calculateAiDuelScore({ roundsCompleted: 4, timeSpentSeconds: 90, hintsUsed: [] });
  assert.equal(scoreResult.score, 400);
  assert.equal(scoreResult.rank, 'CYBER_DEFENDER_MASTER');
});
