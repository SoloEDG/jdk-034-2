import type { Contacts, Move } from '../../../shared/types';
import { routes } from '../../wall/lib/routes';
import { applyMove, createSolverShared, legalMoves, resultKey, solveEntries, type Budget, type SolveResult } from './engine';
import type { BranchPlan, DrillConfig, DrillPlan, Elimination, SearchReport, WorldState } from './types';

const DEFAULT_BUDGET = 1_000_000;
/** 公开前每个深度保留的信念状态上限，超出则标记未搜完 */
const PREFIX_LAYER_CAP = 120;
/** 单个失效局面支配表的节点预算（按触点共享，覆盖全部窗口入口） */
const WORLD_BUDGET = 4_000_000;

function poseKey(contacts: Contacts) {
  return [contacts.lh, contacts.rh, contacts.lf, contacts.rf].join('|');
}

function entryStateKey(world: WorldState) {
  return [poseKey(world.contacts), world.energy].join('|');
}

function validate(routeId: string, config: DrillConfig): string | null {
  const route = routes.find(item => item.id === routeId);
  if (!route) return '找不到该路线';
  if (config.windowStep < 1) return '动作窗口必须从第 1 步起算';
  const unique = new Set(config.candidates);
  if (unique.size !== config.candidates.length) return '圈选的岩点存在重复';
  if (config.candidates.length < 2 || config.candidates.length > 4) return '必须圈选 2~4 个岩点';
  const missing = config.candidates.filter(id => !route.holds.some(hold => hold.id === id));
  if (missing.length) return `岩点 ${missing.join('、')} 不在该路线上`;
  return null;
}

interface PrefixNode {
  world: WorldState;
  moves: Move[];
}

interface WindowOption {
  key: string;
  node: PrefixNode;
  move: Move;
}

interface OptionResult {
  option: WindowOption;
  failed: string;
  /** 窗口动作结束后的局面；坠落时为 null */
  after: WorldState | null;
  fallReason: string | null;
  tail: SolveResult | null;
  incomplete: boolean;
}

/**
 * 虚拟脱落演习规划器。
 *
 * 结构上保证“公开前看不到系统为不同情况选的动作”：
 * 窗口动作（及之前的前缀）由一个对所有失效局面相同的信念状态选出，
 * 只有该步结束、失效岩点公开后，各分支才允许采用不同的适应动作。
 */
export function searchPlan(config: DrillConfig, budgetLimit = DEFAULT_BUDGET): SearchReport {
  const route = routes.find(item => item.id === config.routeId);
  const base: SearchReport = {
    status: 'idle', plan: null, triedWindowMoves: 0, nodesExpanded: 0,
    budget: budgetLimit, exhausted: true, eliminations: [], message: '',
  };
  const invalid = validate(config.routeId, config);
  if (invalid || !route) return { ...base, status: 'invalid', message: invalid ?? '配置无效' };

  const globalBudget: Budget = { nodes: 0, limit: budgetLimit };
  const eliminations: Elimination[] = [];
  const candidates = [...new Set(config.candidates)];
  let cutoffHit = false;
  let prefixEmpty = false;

  // 按深度 BFS 枚举公开前的共用前缀；同触点只保留最高体力的信念状态
  let layer: PrefixNode[] = [{ world: { contacts: { ...route.start }, energy: route.energy }, moves: [] }];
  for (let depth = 0; depth < config.windowStep - 1; depth++) {
    if (globalBudget.nodes > globalBudget.limit) { cutoffHit = true; break; }
    const nextLayer = new Map<string, PrefixNode>();
    for (const node of layer) {
      if (++globalBudget.nodes > globalBudget.limit) { cutoffHit = true; break; }
      for (const move of legalMoves(route, node.world)) {
        const applied = applyMove(route, node.world, null, move);
        if (applied.fallReason) continue;
        if (Object.values(applied.contacts).includes(route.finish)) continue; // 提前到顶无需演习
        const child: PrefixNode = {
          world: { contacts: applied.contacts, energy: applied.energy },
          moves: [...node.moves, move],
        };
        const key = poseKey(child.world.contacts);
        const existing = nextLayer.get(key);
        if (!existing || child.world.energy > existing.world.energy) nextLayer.set(key, child);
      }
    }
    let pooled = [...nextLayer.values()].sort((a, b) => b.world.energy - a.world.energy);
    if (pooled.length > PREFIX_LAYER_CAP) {
      pooled = pooled.slice(0, PREFIX_LAYER_CAP);
      cutoffHit = true; // 前缀被截断：不能断言穷尽
    }
    layer = pooled;
    if (!layer.length) { prefixEmpty = true; break; }
  }

  // 公开前可选择的全部窗口动作（与失效点无关，玩家此时看到的局面相同）
  const options: WindowOption[] = [];
  const optionKeys = new Set<string>();
  for (const node of layer) {
    for (const move of legalMoves(route, node.world)) {
      const key = JSON.stringify({ prefix: node.moves, limb: move.limb, target: move.target });
      if (optionKeys.has(key)) continue;
      optionKeys.add(key);
      options.push({ key, node, move });
    }
  }

  // 每个失效候选：先把窗口后的入口按（触点+体力）去重，再一次性求解，最后映射回各窗口动作
  const perOption = new Map<string, Map<string, OptionResult>>();
  const shared = createSolverShared();
  for (const failed of candidates) {
    const entries: WorldState[] = [];
    const entryByKey = new Map<string, { after: WorldState | null; fallReason: string | null }>();
    for (const option of options) {
      const applied = applyMove(route, option.node.world, failed, option.move);
      const after = applied.fallReason ? null : { contacts: applied.contacts, energy: applied.energy };
      entryByKey.set(option.key, { after, fallReason: applied.fallReason });
      if (after) entries.push(after);
    }
    // 精确入口去重：同触点且同体力的局面在同一失效点下结果完全相同
    const uniqueEntries = [...new Map(entries.map(world => [entryStateKey(world), world])).values()];
    const localBudget: Budget = { nodes: 0, limit: WORLD_BUDGET };
    const { results, complete } = solveEntries(route, uniqueEntries, failed, { budget: localBudget }, shared);
    globalBudget.nodes += localBudget.nodes;
    if (!complete) cutoffHit = true;

    for (const option of options) {
      const probe = entryByKey.get(option.key)!;
      let tail: SolveResult | null = null;
      let incomplete = false;
      if (probe.after) {
        const entry = results.get(resultKey(probe.after, failed));
        tail = entry?.result ?? null;
        if (!tail && entry?.incomplete) incomplete = true;
      }
      if (!perOption.has(option.key)) perOption.set(option.key, new Map());
      perOption.get(option.key)!.set(failed, {
        option, failed, after: probe.after, fallReason: probe.fallReason, tail, incomplete,
      });
    }
  }

  // 汇总：只有对每个失效候选都能到顶的窗口动作才构成全覆盖方案
  let best: { plan: DrillPlan; score: [number, number] } | null = null;
  for (const option of options) {
    const perFailed = perOption.get(option.key)!;
    const branches: BranchPlan[] = [];
    let viable = true;
    for (const failed of candidates) {
      const result = perFailed.get(failed)!;
      if (result.fallReason) {
        eliminations.push({
          prefix: [...option.node.moves], move: option.move, failed,
          step: option.node.moves.length + 1, kind: 'window-fall', detail: result.fallReason,
        });
        viable = false;
        break;
      }
      if (!result.tail) {
        eliminations.push({
          prefix: [...option.node.moves], move: option.move, failed,
          step: option.node.moves.length + 1,
          kind: result.incomplete ? 'cutoff' : 'no-route',
          detail: result.incomplete ? '搜索预算耗尽，未能证明可到顶' : `岩点 ${failed} 失效后无法到顶`,
        });
        viable = false;
        break;
      }
      branches.push({
        failed,
        moves: [option.move, ...result.tail.moves],
        energyTrail: [result.after!.energy, ...result.tail.energyTrail],
        finalEnergy: result.tail.finalEnergy,
      });
    }
    if (!viable) continue;

    const plan: DrillPlan = {
      config,
      prefix: [...option.node.moves],
      windowMove: option.move,
      branches,
      worstEnergy: Math.min(...branches.map(branch => branch.finalEnergy)),
      maxMoves: Math.max(...branches.map(branch => branch.moves.length)),
    };
    const score: [number, number] = [plan.worstEnergy, -plan.maxMoves];
    if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && score[1] > best.score[1])) {
      best = { plan, score };
    }
  }

  const exhausted = !cutoffHit && !prefixEmpty;
  if (best) {
    return {
      ...base, status: 'solved', plan: best.plan, triedWindowMoves: options.length,
      nodesExpanded: globalBudget.nodes, exhausted, eliminations,
      message: `找到全覆盖方案：最差到顶体力 ${best.plan.worstEnergy}`,
    };
  }
  if (!exhausted) {
    return {
      ...base, status: 'cutoff', triedWindowMoves: options.length, nodesExpanded: globalBudget.nodes,
      exhausted: false, eliminations,
      message: '搜索预算耗尽，尚未搜完，无法断言无解。可重放已淘汰的候选动作。',
    };
  }
  return {
    ...base, status: 'infeasible', triedWindowMoves: options.length, nodesExpanded: globalBudget.nodes,
    exhausted: true, eliminations,
    message: '搜索已穷尽：不存在对所有失效情况都能到顶的方案。可重放任意淘汰证据。',
  };
}
