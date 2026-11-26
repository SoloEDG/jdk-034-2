import { evaluate, failures } from '../../actions/lib/evaluate';
import { limbs } from '../../limbs/lib/support';
import type { Contacts, Move, Route } from '../../../shared/types';
import type { WorldState } from './types';

export interface AppliedMove {
  move: Move;
  contacts: Contacts;
  energy: number;
  /** null 表示动作成功，否则为坠落原因 */
  fallReason: string | null;
}

function isBearingDead(contacts: Contacts, move: Move, dead: string | null) {
  if (!dead) return false;
  // 动作结束后仍有别的肢体承重在失效岩点上，即坠落
  return limbs.some(limb => limb !== move.limb && contacts[limb] === dead);
}

/**
 * 按普通抓点与体力规则执行一个动作，并叠加“失效岩点”规则：
 * - 失效岩点在失效前按普通岩点行动；
 * - 该步结束后若仍承重于已失效岩点，记坠落。
 */
export function applyMove(route: Route, world: WorldState, dead: string | null, move: Move): AppliedMove {
  const preview = evaluate(route, world.contacts, move, world.energy);
  if (!preview || preview.failure) {
    const reason = preview?.failure ? failures[preview.failure] : '岩点已占用或与肢体不匹配';
    return { move, contacts: world.contacts, energy: world.energy, fallReason: reason };
  }
  const contacts = preview.next;
  const fallReason = isBearingDead(contacts, move, dead) ? `动作结束后仍承重于失效岩点 ${dead}` : null;
  return { move, contacts, energy: world.energy - preview.cost, fallReason };
}

/** 列出当前局面下所有合法（普通规则下可成功）动作；动作过程中失效点仍按普通点对待。 */
export function legalMoves(route: Route, world: WorldState): Move[] {
  const result: Move[] = [];
  for (const limb of limbs) {
    for (const hold of route.holds) {
      const move: Move = { limb, target: hold.id };
      const preview = evaluate(route, world.contacts, move, world.energy);
      if (preview && !preview.failure) result.push(move);
    }
  }
  return result;
}

export interface SolveResult {
  moves: Move[];
  energyTrail: number[];
  finalEnergy: number;
}

export interface Budget {
  nodes: number;
  limit: number;
}

interface SolverOptions {
  budget: Budget;
  maxDepth?: number;
}

function stateKey(contacts: Contacts, energy: number, dead: string) {
  return [contacts.lh, contacts.rh, contacts.lf, contacts.rf, energy, dead].join('|');
}

/** solveEntries 结果表使用的统一键（触点+体力+失效点） */
export function resultKey(world: WorldState, dead: string) {
  return stateKey(world.contacts, world.energy, dead);
}

export interface EntrySolution {
  result: SolveResult | null;
  /** 仅当 result 为 null 时有效：是否因预算截断而“未证明” */
  incomplete: boolean;
}

interface MemoValue {
  /** 从该状态到顶能取得的最高剩余体力；-1 表示已证明无解 */
  finalEnergy: number;
  /** 取得该最优值的下一动作（用于重建） */
  nextMove: Move | null;
}

/**
 * 多入口共享求解（精确状态记忆化 DFS）。
 *
 * 每步体力严格下降（成本恒为正），因此同一精确状态（触点+体力+失效点）沿任一路径都不会重复，
 * 也不会形成回路；而“某精确状态能否到顶及最优到顶体力”只取决于状态本身、与到达路径无关，
 * 故所有入口可安全共享同一张记忆表，每个状态全图只求解一次。
 * 记忆只存最优到顶体力与下一动作（轻量），不缓存后继数组，内存占用小。
 * complete=false 表示预算截断，未证明的状态不能判为无解。
 */
export interface SolverShared {
  memo: Map<string, MemoValue>;
}

export function createSolverShared(): SolverShared {
  return { memo: new Map() };
}

export function solveEntries(
  route: Route,
  entries: WorldState[],
  dead: string,
  options: SolverOptions,
  shared?: SolverShared,
): { results: Map<string, EntrySolution>; complete: boolean; budget: Budget } {
  const budget = options.budget;
  const maxDepth = options.maxDepth ?? 40;
  const memo = shared?.memo ?? new Map<string, MemoValue>();
  const cut = { hit: false };

  /** 记忆化 DFS：返回该状态到顶的最高剩余体力；不可达返回 null（未证明或已证无解由 cut 区分） */
  function dfs(world: WorldState, depth: number): MemoValue | null {
    if (depth > maxDepth) return { finalEnergy: -1, nextMove: null };
    const key = stateKey(world.contacts, world.energy, dead);
    const cached = memo.get(key);
    if (cached !== undefined) return cached;
    if (++budget.nodes > budget.limit) { cut.hit = true; return null; } // 不写入记忆：未证明

    if (Object.values(world.contacts).includes(route.finish)) {
      const done: MemoValue = { finalEnergy: world.energy, nextMove: null };
      memo.set(key, done);
      return done;
    }

    let bestFinal = -1;
    let bestMove: Move | null = null;
    // 该状态此前未被记忆，故其合法动作只在这一次探索中计算，不产生重复评估
    for (const move of legalMoves(route, world)) {
      const applied = applyMove(route, world, dead, move);
      if (applied.fallReason) continue;
      const tail = dfs({ contacts: applied.contacts, energy: applied.energy }, depth + 1);
      if (!tail || tail.finalEnergy < 0) continue;
      if (tail.finalEnergy > bestFinal) {
        bestFinal = tail.finalEnergy;
        bestMove = move;
      }
    }
    const value: MemoValue | null = bestMove
      ? { finalEnergy: bestFinal, nextMove: bestMove }
      : (cut.hit ? null : { finalEnergy: -1, nextMove: null });
    // 截断时不缓存否定结论，避免污染后续入口
    if (value) memo.set(key, value);
    return value;
  }

  function reconstruct(entry: WorldState, value: MemoValue): SolveResult | null {
    if (value.finalEnergy < 0) return null;
    const moves: Move[] = [];
    const trail: number[] = [];
    let world: WorldState = { contacts: { ...entry.contacts }, energy: entry.energy };
    let guard = 0;
    while (!Object.values(world.contacts).includes(route.finish) && guard++ <= maxDepth) {
      const key = stateKey(world.contacts, world.energy, dead);
      const node = memo.get(key);
      if (!node || !node.nextMove) return null;
      const applied = applyMove(route, world, dead, node.nextMove);
      if (applied.fallReason) return null;
      world = { contacts: applied.contacts, energy: applied.energy };
      moves.push(node.nextMove);
      trail.push(applied.energy);
    }
    if (!Object.values(world.contacts).includes(route.finish)) return null;
    return { moves, energyTrail: trail, finalEnergy: world.energy };
  }

  const results = new Map<string, EntrySolution>();
  const seen = new Set<string>();
  for (const entry of entries) {
    const entryKey = stateKey(entry.contacts, entry.energy, dead);
    if (seen.has(entryKey)) continue;
    seen.add(entryKey);
    const value = dfs({ contacts: { ...entry.contacts }, energy: entry.energy }, 0);
    if (!value) {
      results.set(entryKey, { result: null, incomplete: true });
    } else if (value.finalEnergy < 0) {
      results.set(entryKey, { result: null, incomplete: false });
    } else {
      results.set(entryKey, { result: reconstruct(entry, value), incomplete: false });
    }
  }
  return { results, complete: !cut.hit, budget };
}

/** 单入口到顶求解（多入口求解的便捷封装）。 */
export function solveWorld(
  route: Route,
  start: WorldState,
  dead: string,
  options: SolverOptions,
): SolveResult | null {
  const { results } = solveEntries(route, [start], dead, options);
  return results.get(stateKey(start.contacts, start.energy, dead))?.result ?? null;
}
