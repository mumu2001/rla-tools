import { companyHasPower } from '../data/companies';
import type { CompanyId, CompanyState, SolverOptions, TrainType } from '../types/game';
import type { ResolvedHex, ResolvedNode } from './board';
import { edgeLinkKey, hexKey, neighborCoord, oppositeEdge } from './hex';

export interface RouteStop {
  hexKey: string;
  nodeId: string;
  kind: ResolvedNode['kind'];
  label: string;
  revenue: number;
  skipped?: boolean;
  doubled?: boolean;
  isLocal?: boolean;
}

export interface SingleTrainRoute {
  trainType: TrainType;
  displayLabel?: string;
  revenue: number;
  stops: RouteStop[];
  /** Used internal track segment keys `${hexKey}:${segIndex}` */
  usedSegments: string[];
  /** Used hex boundary link keys */
  usedEdgeLinks: string[];
  /** Sequence of hexKeys for drawing */
  hexPath: string[];
  isLocalLine: boolean;
  usesCircus?: boolean;
}

export interface RevenueSolution {
  totalRevenue: number;
  trainRoutes: SingleTrainRoute[];
  exact: boolean;
  searchedStates: number;
}

interface InternalNodeInfo {
  nodeKey: string;
  hexKey: string;
  offboardGroupId: string;
  node: ResolvedNode;
  tokens: CompanyId[];
  hasCompanyToken: boolean;
  isFullBlocked: boolean;
  label: string;
}

interface PortEdgeTransition {
  segKey: string;
  linkKey: string;
  targetPort?: { hexKey: string; edge: number };
  targetNode?: InternalNodeInfo;
}

type NodeExitTransition =
  | {
      kind: 'port';
      segKey: string;
      linkKey: string;
      viaPortEdge: number;
      nextHexKey: string;
      nextEntryEdge: number;
    }
  | {
      kind: 'node';
      segKey: string;
      targetNode: InternalNodeInfo;
    };

interface TrainPlanUnit {
  stopLimit: number;
  trainType: TrainType;
  displayLabel?: string;
}

function getBaseTrainStops(train: TrainType): number {
  if (train === '∞') return Infinity;
  if (train === '2P') return 2;
  return Number(train);
}

function buildTrainPlans(company: CompanyState): TrainPlanUnit[][] {
  const hasExpress = companyHasPower(company, 'XR');
  const hasCoupling = companyHasPower(company, 'CO');
  const plans: TrainPlanUnit[][] = [];
  const seenPlanSigs = new Set<string>();

  const addPlan = (units: TrainPlanUnit[]) => {
    const sorted = [...units].sort((a, b) => b.stopLimit - a.stopLimit);
    const sig = sorted.map((u) => `${u.stopLimit}:${u.displayLabel ?? u.trainType}`).join('|');
    if (seenPlanSigs.has(sig)) return;
    seenPlanSigs.add(sig);
    plans.push(sorted);
  };

  // Base uncoupled/unsplit plan
  const baseExpress = company.trains.length === 1 && hasExpress ? 1 : 0;
  addPlan(
    company.trains.map((t) => ({
      stopLimit: getBaseTrainStops(t) + baseExpress,
      trainType: t,
    }))
  );

  if (hasCoupling) {
    if (company.trains.length === 1) {
      const total = getBaseTrainStops(company.trains[0]);
      if (Number.isFinite(total) && total >= 4) {
        for (let a = 2; a <= Math.floor(total / 2); a++) {
          const b = total - a;
          addPlan([
            { stopLimit: a, trainType: String(a) as TrainType, displayLabel: `${a}列車 (分割)` },
            { stopLimit: b, trainType: String(b) as TrainType, displayLabel: `${b}列車 (分割)` },
          ]);
        }
      }
    } else if (company.trains.length >= 2) {
      const n = company.trains.length;
      for (let mask = 1; mask < 1 << n; mask++) {
        let bitCount = 0;
        let coupledStops = 0;
        const uncoupled: TrainPlanUnit[] = [];
        for (let i = 0; i < n; i++) {
          const t = company.trains[i];
          if (mask & (1 << i)) {
            bitCount += 1;
            coupledStops += getBaseTrainStops(t);
          } else {
            uncoupled.push({ stopLimit: getBaseTrainStops(t), trainType: t });
          }
        }
        if (bitCount < 2) continue;
        const resultsInSingleTrain = uncoupled.length === 0;
        const finalLimit = coupledStops + (resultsInSingleTrain && hasExpress ? 1 : 0);
        const rawTrainStr = coupledStops === Infinity ? '∞' : String(coupledStops);
        const xrSuffix = resultsInSingleTrain && hasExpress ? '・XR+1' : '';
        addPlan([
          {
            stopLimit: finalLimit,
            trainType: (coupledStops === Infinity ? '∞' : rawTrainStr) as TrainType,
            displayLabel: `${rawTrainStr}列車 (連結${xrSuffix})`,
          },
          ...uncoupled,
        ]);
      }
    }
  }

  return plans;
}

export function solveCompanyRevenue(
  resolvedHexes: Map<string, ResolvedHex>,
  tokensMap: Record<string, CompanyId[]>,
  company: CompanyState,
  options: SolverOptions
): RevenueSolution[] {
  if (company.trains.length === 0) {
    return [];
  }

  const hasOvernight = companyHasPower(company, 'ON');
  const hasCircus = companyHasPower(company, 'CI');
  const hasSuburb = companyHasPower(company, 'SU');
  const getNodeRevenue = (nd: ResolvedNode): number =>
    nd.baseValue + (hasSuburb ? nd.suburbBonus : 0);

  // 1. Index all internal nodes & check which ports are live across hex boundaries
  const nodeInfoMap = new Map<string, InternalNodeInfo>();
  const hexPortSegments = new Map<string, { segIdx: number; a: 'port' | 'node'; b: 'port' | 'node'; raw: ResolvedHex['segments'][number] }[]>();

  for (const [hKey, rHex] of resolvedHexes) {
    for (const nd of rHex.nodes) {
      const nKey = `${hKey}:${nd.id}`;
      const toks = tokensMap[nKey] ?? [];
      const hasCompanyToken = toks.includes(company.id);
      const isFullBlocked =
        nd.kind === 'city' && nd.slots > 0 && toks.length >= nd.slots && !hasCompanyToken;
      const label = rHex.base.label || (nd.kind === 'town' ? '町' : nd.kind === 'offboard' ? '盤外' : hKey);
      nodeInfoMap.set(nKey, {
        nodeKey: nKey,
        hexKey: hKey,
        offboardGroupId: rHex.base.instanceId,
        node: nd,
        tokens: toks,
        hasCompanyToken,
        isFullBlocked,
        label,
      });
    }

    rHex.segments.forEach((seg, segIdx) => {
      if (seg.a.type === 'port') {
        const pk = `${hKey}:${seg.a.edge}`;
        if (!hexPortSegments.has(pk)) hexPortSegments.set(pk, []);
        hexPortSegments.get(pk)!.push({
          segIdx,
          a: 'port',
          b: seg.b.type,
          raw: seg,
        });
      }
      if (seg.b.type === 'port') {
        const pk = `${hKey}:${seg.b.edge}`;
        if (!hexPortSegments.has(pk)) hexPortSegments.set(pk, []);
        hexPortSegments.get(pk)!.push({
          segIdx,
          a: 'port',
          b: seg.a.type,
          raw: seg,
        });
      }
    });
  }

  // Helper: does `(hKey, edge)` legally connect to neighbor hex across the boundary?
  const getConnectedNeighbor = (
    hKey: string,
    edge: number
  ): { nbKey: string; nbEntryEdge: number; linkKey: string } | null => {
    const rHex = resolvedHexes.get(hKey);
    if (!rHex) return null;
    if (rHex.base.blackBorderEdges.includes(edge)) return null;

    const nbCoord = neighborCoord(rHex.base.q, rHex.base.r, edge);
    const nbKey = hexKey(nbCoord.q, nbCoord.r);
    const nbHex = resolvedHexes.get(nbKey);
    if (!nbHex) return null;

    const opp = oppositeEdge(edge);
    if (nbHex.base.blackBorderEdges.includes(opp)) return null;

    // Must have track segment on neighbor's opposite port too
    if (!hexPortSegments.has(`${nbKey}:${opp}`)) return null;

    return {
      nbKey,
      nbEntryEdge: opp,
      linkKey: edgeLinkKey(rHex.base.q, rHex.base.r, edge),
    };
  };

  // Precompute outgoing transitions from any node `${hKey}:${nodeId}`
  const nodeExits = new Map<string, NodeExitTransition[]>();
  for (const [hKey, rHex] of resolvedHexes) {
    rHex.segments.forEach((seg, segIdx) => {
      const segKey = `${hKey}:${segIdx}`;
      if (seg.a.type === 'node' && seg.b.type === 'port') {
        const nKey = `${hKey}:${seg.a.nodeId}`;
        const conn = getConnectedNeighbor(hKey, seg.b.edge);
        if (conn) {
          if (!nodeExits.has(nKey)) nodeExits.set(nKey, []);
          nodeExits.get(nKey)!.push({
            kind: 'port',
            segKey,
            linkKey: conn.linkKey,
            viaPortEdge: seg.b.edge,
            nextHexKey: conn.nbKey,
            nextEntryEdge: conn.nbEntryEdge,
          });
        }
      } else if (seg.b.type === 'node' && seg.a.type === 'port') {
        const nKey = `${hKey}:${seg.b.nodeId}`;
        const conn = getConnectedNeighbor(hKey, seg.a.edge);
        if (conn) {
          if (!nodeExits.has(nKey)) nodeExits.set(nKey, []);
          nodeExits.get(nKey)!.push({
            kind: 'port',
            segKey,
            linkKey: conn.linkKey,
            viaPortEdge: seg.a.edge,
            nextHexKey: conn.nbKey,
            nextEntryEdge: conn.nbEntryEdge,
          });
        }
      } else if (seg.a.type === 'node' && seg.b.type === 'node') {
        const keyA = `${hKey}:${seg.a.nodeId}`;
        const keyB = `${hKey}:${seg.b.nodeId}`;
        const infoA = nodeInfoMap.get(keyA);
        const infoB = nodeInfoMap.get(keyB);
        if (infoA && infoB) {
          if (!nodeExits.has(keyA)) nodeExits.set(keyA, []);
          nodeExits.get(keyA)!.push({ kind: 'node', segKey, targetNode: infoB });
          if (!nodeExits.has(keyB)) nodeExits.set(keyB, []);
          nodeExits.get(keyB)!.push({ kind: 'node', segKey, targetNode: infoA });
        }
      }
    });
  }

  // Helper: when entering `hKey` at `entryEdge`, list all segments in `hKey` touching `entryEdge`
  const getEntryTransitions = (hKey: string, entryEdge: number): PortEdgeTransition[] => {
    const rHex = resolvedHexes.get(hKey);
    if (!rHex) return [];
    const out: PortEdgeTransition[] = [];
    rHex.segments.forEach((seg, segIdx) => {
      const segKey = `${hKey}:${segIdx}`;
      if (seg.a.type === 'port' && seg.a.edge === entryEdge) {
        if (seg.b.type === 'port') {
          const conn = getConnectedNeighbor(hKey, seg.b.edge);
          if (conn) {
            out.push({
              segKey,
              linkKey: conn.linkKey,
              targetPort: { hexKey: conn.nbKey, edge: conn.nbEntryEdge },
            });
          }
        } else {
          const nInfo = nodeInfoMap.get(`${hKey}:${seg.b.nodeId}`);
          if (nInfo) {
            out.push({ segKey, linkKey: '', targetNode: nInfo });
          }
        }
      } else if (seg.b.type === 'port' && seg.b.edge === entryEdge) {
        if (seg.a.type === 'port') {
          const conn = getConnectedNeighbor(hKey, seg.a.edge);
          if (conn) {
            out.push({
              segKey,
              linkKey: conn.linkKey,
              targetPort: { hexKey: conn.nbKey, edge: conn.nbEntryEdge },
            });
          }
        } else {
          const nInfo = nodeInfoMap.get(`${hKey}:${seg.a.nodeId}`);
          if (nInfo) {
            out.push({ segKey, linkKey: '', targetNode: nInfo });
          }
        }
      }
    });
    return out;
  };

  // 2. Enumerate valid routes for each distinct stop limit across all train plans
  const trainPlans = buildTrainPlans(company);
  const uniqueLimits = Array.from(
    new Set(trainPlans.flatMap((plan) => plan.map((unit) => unit.stopLimit)))
  );
  const routesByLimit = new Map<number, SingleTrainRoute[]>();

  const companyTokenNodes = Array.from(nodeInfoMap.values()).filter((n) => n.hasCompanyToken);
  if (companyTokenNodes.length === 0) {
    return [];
  }

  for (const maxStops of uniqueLimits) {
    const bestByKey = new Map<string, SingleTrainRoute>();

    const recordRoute = (
      revenue: number,
      stops: RouteStop[],
      usedSegs: string[],
      usedLinks: string[],
      hexPath: string[],
      isLocalLine: boolean,
      usesCircus: boolean
    ) => {
      if (revenue <= 0) return;
      const segSig = [...usedSegs].sort().join(',');
      const stopSig = stops
        .map((s) => `${s.hexKey}:${s.nodeId}:${s.skipped ? 'S' : s.doubled ? 'D' : 'C'}`)
        .join('>');
      const dedupKey = `${isLocalLine ? 'L' : 'R'}|${usesCircus ? 'C1' : 'C0'}|${segSig}|${stopSig}`;
      const prev = bestByKey.get(dedupKey);
      if (!prev || revenue > prev.revenue) {
        bestByKey.set(dedupKey, {
          trainType: maxStops === Infinity ? '∞' : (String(maxStops) as TrainType),
          revenue,
          stops: [...stops],
          usedSegments: [...usedSegs],
          usedEdgeLinks: [...usedLinks],
          hexPath: [...hexPath],
          isLocalLine,
          usesCircus,
        });
      }
    };

    // Local line options (single city with company's token)
    if (options.allowLocalLines) {
      for (const tokNode of companyTokenNodes) {
        const localRev = getNodeRevenue(tokNode.node);
        if (localRev > 0) {
          recordRoute(
            localRev,
            [
              {
                hexKey: tokNode.hexKey,
                nodeId: tokNode.node.id,
                kind: 'city',
                label: tokNode.label,
                revenue: localRev,
                isLocal: true,
              },
            ],
            [],
            [],
            [tokNode.hexKey],
            true,
            false
          );
        }
      }
    }

    // DFS from every start City or Offboard
    // To avoid symmetric duplicate paths (A->B and B->A), we can still explore from all nodes
    // and deduplicate by segment+stop canonical signature, or restrict start <= end.
    // Exploring from all valid start nodes is simple and handles asymmetric OV/CI skips & doubles properly.
    const visitedNodes = new Set<string>();
    const visitedOffboards = new Set<string>();
    const usedSegSet = new Set<string>();
    const usedLinkSet = new Set<string>();
    const usedSegList: string[] = [];
    const usedLinkList: string[] = [];
    const stopsList: RouteStop[] = [];
    const hexPathList: string[] = [];

    let dfsOps = 0;
    const MAX_DFS_OPS = 250000;

    const visitInternalNode = (
      tn: InternalNodeInfo,
      stopCount: number,
      rev: number,
      hasToken: boolean,
      usedCircus: boolean
    ) => {
      if (++dfsOps > MAX_DFS_OPS) return;
      if (visitedNodes.has(tn.nodeKey)) return;
      visitedNodes.add(tn.nodeKey);

      if (tn.node.kind === 'junction') {
        // Continue without counting a stop
        continueFromNode(tn, stopCount, rev, hasToken, usedCircus);
      } else if (tn.node.kind === 'town') {
        const nextStops = stopCount + (options.ditsCountAsStops ? 1 : 0);
        if (nextStops <= maxStops) {
          const townRev = getNodeRevenue(tn.node);
          stopsList.push({
            hexKey: tn.hexKey,
            nodeId: tn.node.id,
            kind: 'town',
            label: tn.label,
            revenue: townRev,
          });
          // Cannot terminate at a town/dit, must continue
          continueFromNode(tn, nextStops, rev + townRev, hasToken, usedCircus);
          stopsList.pop();
        }
      } else if (tn.node.kind === 'offboard') {
        if (!visitedOffboards.has(tn.offboardGroupId)) {
          const nextHasToken = hasToken || tn.hasCompanyToken;
          const offRev = getNodeRevenue(tn.node);
          // Normal 1-stop offboard
          const nextStops = stopCount + 1;
          if (nextStops <= maxStops) {
            const nextRev = rev + offRev;
            stopsList.push({
              hexKey: tn.hexKey,
              nodeId: tn.node.id,
              kind: 'offboard',
              label: tn.label,
              revenue: offRev,
            });
            if (nextHasToken && stopsList.some((s) => !s.skipped)) {
              recordRoute(nextRev, stopsList, usedSegList, usedLinkList, hexPathList, false, usedCircus);
            }
            stopsList.pop();
          }
          // CIRCUS 2-stop doubled offboard
          if (hasCircus && !usedCircus && stopCount + 2 <= maxStops) {
            const dblRev = rev + offRev * 2;
            stopsList.push({
              hexKey: tn.hexKey,
              nodeId: tn.node.id,
              kind: 'offboard',
              label: tn.label,
              revenue: offRev * 2,
              doubled: true,
            });
            if (nextHasToken && stopsList.some((s) => !s.skipped)) {
              recordRoute(dblRev, stopsList, usedSegList, usedLinkList, hexPathList, false, true);
            }
            stopsList.pop();
          }
        }
      } else if (tn.node.kind === 'city') {
        const nextHasToken = hasToken || tn.hasCompanyToken;
        const cityRev = getNodeRevenue(tn.node);
        // Option A1: Count this city as a normal 1-stop
        const nextStops = stopCount + 1;
        if (nextStops <= maxStops) {
          const nextRev = rev + cityRev;
          stopsList.push({
            hexKey: tn.hexKey,
            nodeId: tn.node.id,
            kind: 'city',
            label: tn.label,
            revenue: cityRev,
          });
          if (nextHasToken && nextStops >= 2) {
            recordRoute(nextRev, stopsList, usedSegList, usedLinkList, hexPathList, false, usedCircus);
          }
          // Only continue past city if NOT full-blocked
          if (!tn.isFullBlocked && nextStops < maxStops) {
            continueFromNode(tn, nextStops, nextRev, nextHasToken, usedCircus);
          }
          stopsList.pop();
        }

        // Option A2: CIRCUS (CI) — consume 2 stops to count this city twice (2x revenue)
        if (hasCircus && !usedCircus && stopCount + 2 <= maxStops) {
          const dblStops = stopCount + 2;
          const dblRev = rev + cityRev * 2;
          stopsList.push({
            hexKey: tn.hexKey,
            nodeId: tn.node.id,
            kind: 'city',
            label: tn.label,
            revenue: cityRev * 2,
            doubled: true,
          });
          if (nextHasToken && dblStops >= 2) {
            recordRoute(dblRev, stopsList, usedSegList, usedLinkList, hexPathList, false, true);
          }
          if (!tn.isFullBlocked && dblStops < maxStops) {
            continueFromNode(tn, dblStops, dblRev, nextHasToken, true);
          }
          stopsList.pop();
        }

        // Option B: If full-blocked and company has Overnight (ON), skip with 0 revenue and 0 stop slots consumed
        if (tn.isFullBlocked && hasOvernight && stopCount < maxStops) {
          stopsList.push({
            hexKey: tn.hexKey,
            nodeId: tn.node.id,
            kind: 'city',
            label: tn.label,
            revenue: 0,
            skipped: true,
          });
          continueFromNode(tn, stopCount, rev, hasToken, usedCircus);
          stopsList.pop();
        }
      }

      visitedNodes.delete(tn.nodeKey);
    };

    const stepThroughPort = (
      currHexKey: string,
      entryEdge: number,
      stopCount: number,
      rev: number,
      hasToken: boolean,
      usedCircus: boolean
    ) => {
      if (++dfsOps > MAX_DFS_OPS) return;

      const transitions = getEntryTransitions(currHexKey, entryEdge);
      for (const tr of transitions) {
        if (usedSegSet.has(tr.segKey)) continue;
        if (tr.linkKey && usedLinkSet.has(tr.linkKey)) continue;

        usedSegSet.add(tr.segKey);
        usedSegList.push(tr.segKey);
        if (tr.linkKey) {
          usedLinkSet.add(tr.linkKey);
          usedLinkList.push(tr.linkKey);
        }
        hexPathList.push(currHexKey);

        if (tr.targetPort) {
          stepThroughPort(tr.targetPort.hexKey, tr.targetPort.edge, stopCount, rev, hasToken, usedCircus);
        } else if (tr.targetNode) {
          visitInternalNode(tr.targetNode, stopCount, rev, hasToken, usedCircus);
        }

        hexPathList.pop();
        if (tr.linkKey) {
          usedLinkSet.delete(tr.linkKey);
          usedLinkList.pop();
        }
        usedSegSet.delete(tr.segKey);
        usedSegList.pop();
      }
    };

    const continueFromNode = (
      nodeInfo: InternalNodeInfo,
      stopCount: number,
      rev: number,
      hasToken: boolean,
      usedCircus: boolean
    ) => {
      const exits = nodeExits.get(nodeInfo.nodeKey) ?? [];
      for (const ex of exits) {
        if (ex.kind === 'port') {
          if (usedSegSet.has(ex.segKey) || usedLinkSet.has(ex.linkKey)) continue;
          usedSegSet.add(ex.segKey);
          usedSegList.push(ex.segKey);
          usedLinkSet.add(ex.linkKey);
          usedLinkList.push(ex.linkKey);

          stepThroughPort(ex.nextHexKey, ex.nextEntryEdge, stopCount, rev, hasToken, usedCircus);

          usedLinkList.pop();
          usedLinkSet.delete(ex.linkKey);
          usedSegList.pop();
          usedSegSet.delete(ex.segKey);
        } else {
          if (usedSegSet.has(ex.segKey)) continue;
          usedSegSet.add(ex.segKey);
          usedSegList.push(ex.segKey);
          hexPathList.push(ex.targetNode.hexKey);

          visitInternalNode(ex.targetNode, stopCount, rev, hasToken, usedCircus);

          hexPathList.pop();
          usedSegList.pop();
          usedSegSet.delete(ex.segKey);
        }
      }
    };

    for (const startNode of nodeInfoMap.values()) {
      if (startNode.node.kind !== 'city' && startNode.node.kind !== 'offboard') continue;
      if (dfsOps > MAX_DFS_OPS) break;

      visitedNodes.add(startNode.nodeKey);
      if (startNode.node.kind === 'offboard') {
        visitedOffboards.add(startNode.offboardGroupId);
      }

      // Normal 1-stop start
      const startRev = getNodeRevenue(startNode.node);
      stopsList.push({
        hexKey: startNode.hexKey,
        nodeId: startNode.node.id,
        kind: startNode.node.kind,
        label: startNode.label,
        revenue: startRev,
      });
      hexPathList.push(startNode.hexKey);

      continueFromNode(
        startNode,
        1,
        startRev,
        startNode.hasCompanyToken,
        false
      );

      hexPathList.pop();
      stopsList.pop();

      // CIRCUS 2-stop doubled start (needs maxStops >= 3 so at least 1 more stop can be reached)
      if (hasCircus && maxStops >= 3) {
        stopsList.push({
          hexKey: startNode.hexKey,
          nodeId: startNode.node.id,
          kind: startNode.node.kind,
          label: startNode.label,
          revenue: startRev * 2,
          doubled: true,
        });
        hexPathList.push(startNode.hexKey);

        continueFromNode(
          startNode,
          2,
          startRev * 2,
          startNode.hasCompanyToken,
          true
        );

        hexPathList.pop();
        stopsList.pop();
      }

      if (startNode.node.kind === 'offboard') {
        visitedOffboards.delete(startNode.offboardGroupId);
      }
      visitedNodes.delete(startNode.nodeKey);
    }

    const sorted = Array.from(bestByKey.values()).sort((a, b) => b.revenue - a.revenue);
    routesByLimit.set(maxStops, sorted);
  }

  // 3. Branch-and-Bound across all valid train plans (handles CO split/coupling + once-per-OR CI limit)
  const topSolutions: RevenueSolution[] = [];
  let searchedStates = 0;
  let exact = true;
  const MAX_SEARCH_STATES = 150000;

  const insertSolution = (sol: RevenueSolution) => {
    const sig = sol.trainRoutes
      .map(
        (r) =>
          `${r.displayLabel ?? r.trainType}:${r.revenue}:${r.stops.map((s) => `${s.hexKey}${s.nodeId}${s.skipped ? 'S' : s.doubled ? 'D' : 'C'}`).join('-')}`
      )
      .sort()
      .join('|');

    if (
      topSolutions.some(
        (existing) =>
          existing.trainRoutes
            .map(
              (r) =>
                `${r.displayLabel ?? r.trainType}:${r.revenue}:${r.stops.map((s) => `${s.hexKey}${s.nodeId}${s.skipped ? 'S' : s.doubled ? 'D' : 'C'}`).join('-')}`
            )
            .sort()
            .join('|') === sig
      )
    ) {
      return;
    }

    topSolutions.push(sol);
    topSolutions.sort((a, b) => b.totalRevenue - a.totalRevenue);
    if (topSolutions.length > options.maxResults) {
      topSolutions.length = options.maxResults;
    }
  };

  for (const plan of trainPlans) {
    const candidateLists = plan.map((unit) => routesByLimit.get(unit.stopLimit) ?? []);
    const suffixMax = new Array<number>(plan.length + 1).fill(0);
    for (let i = plan.length - 1; i >= 0; i--) {
      const topRev = candidateLists[i][0]?.revenue ?? 0;
      suffixMax[i] = suffixMax[i + 1] + topRev;
    }

    const usedGlobalSegs = new Set<string>();
    const usedGlobalLinks = new Set<string>();
    const chosenRoutes: SingleTrainRoute[] = [];

    const search = (idx: number, currentRev: number, usedGlobalCircus: boolean) => {
      searchedStates++;
      if (searchedStates > MAX_SEARCH_STATES) {
        exact = false;
        return;
      }

      const worstKept =
        topSolutions.length >= options.maxResults
          ? topSolutions[topSolutions.length - 1].totalRevenue
          : 0;

      if (currentRev + suffixMax[idx] <= worstKept && topSolutions.length >= options.maxResults) {
        return;
      }

      if (idx === plan.length) {
        if (currentRev > 0) {
          insertSolution({
            totalRevenue: currentRev,
            trainRoutes: [...chosenRoutes],
            exact,
            searchedStates,
          });
        }
        return;
      }

      const unit = plan[idx];
      const candidates = candidateLists[idx];
      for (const cand of candidates) {
        if (cand.usesCircus && usedGlobalCircus) continue;

        if (
          topSolutions.length >= options.maxResults &&
          currentRev + cand.revenue + suffixMax[idx + 1] <=
            topSolutions[topSolutions.length - 1].totalRevenue
        ) {
          break;
        }

        let conflict = false;
        for (const s of cand.usedSegments) {
          if (usedGlobalSegs.has(s)) {
            conflict = true;
            break;
          }
        }
        if (!conflict) {
          for (const l of cand.usedEdgeLinks) {
            if (usedGlobalLinks.has(l)) {
              conflict = true;
              break;
            }
          }
        }
        if (conflict) continue;

        for (const s of cand.usedSegments) usedGlobalSegs.add(s);
        for (const l of cand.usedEdgeLinks) usedGlobalLinks.add(l);
        chosenRoutes.push({
          ...cand,
          trainType: unit.trainType,
          displayLabel: unit.displayLabel,
        });

        search(idx + 1, currentRev + cand.revenue, usedGlobalCircus || Boolean(cand.usesCircus));

        chosenRoutes.pop();
        for (const l of cand.usedEdgeLinks) usedGlobalLinks.delete(l);
        for (const s of cand.usedSegments) usedGlobalSegs.delete(s);

        if (!exact) return;
      }

      if (currentRev + suffixMax[idx + 1] > worstKept || topSolutions.length < options.maxResults) {
        search(idx + 1, currentRev, usedGlobalCircus);
      }
    };

    search(0, 0, false);
  }

  return topSolutions.map((s) => ({ ...s, exact, searchedStates }));
}
