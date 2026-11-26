import type { Move } from '../../../shared/types';
import { routes } from '../../wall/lib/routes';
import { applyMove } from './engine';
import type { DrillPlan, Elimination, WorldState } from './types';

export type PhaseKind = 'prefix' | 'window' | 'adapt';

export interface RehearsalFrame {
  step: number;
  phase: PhaseKind;
  move: Move;
  before: WorldState;
  after: WorldState;
  failed: string | null;
  /** 失效是否已对玩家公开 */
  revealed: boolean;
  fallReason: string | null;
  reachedTop: boolean;
}

export interface Replay {
  routeId: string;
  failed: string;
  frames: RehearsalFrame[];
  fell: boolean;
}

function buildFrames(
  routeId: string,
  start: WorldState,
  prefix: Move[],
  windowMove: Move,
  windowStep: number,
  failed: string,
  adapt: Move[],
): Replay {
  const route = routes.find(item => item.id === routeId)!;
  const frames: RehearsalFrame[] = [];
  let world = start;

  prefix.forEach((move, index) => {
    const before = { contacts: { ...world.contacts }, energy: world.energy };
    const applied = applyMove(route, world, null, move);
    const after = { contacts: applied.contacts, energy: applied.energy };
    frames.push({
      step: index + 1, phase: 'prefix', move, before, after,
      failed: null, revealed: false, fallReason: applied.fallReason,
      reachedTop: Object.values(after.contacts).includes(route.finish),
    });
    world = after;
  });

  const windowBefore = { contacts: { ...world.contacts }, energy: world.energy };
  const windowApplied = applyMove(route, world, failed, windowMove);
  const windowAfter = { contacts: windowApplied.contacts, energy: windowApplied.energy };
  frames.push({
    step: windowStep, phase: 'window', move: windowMove, before: windowBefore, after: windowAfter,
    failed, revealed: true, fallReason: windowApplied.fallReason,
    reachedTop: Object.values(windowAfter.contacts).includes(route.finish),
  });
  world = windowAfter;

  for (let i = 0; i < adapt.length; i++) {
    const move = adapt[i];
    const before = { contacts: { ...world.contacts }, energy: world.energy };
    const applied = applyMove(route, world, failed, move);
    const after = { contacts: applied.contacts, energy: applied.energy };
    frames.push({
      step: windowStep + 1 + i, phase: 'adapt', move, before, after,
      failed, revealed: true, fallReason: applied.fallReason,
      reachedTop: Object.values(after.contacts).includes(route.finish),
    });
    world = after;
    if (applied.fallReason) break;
  }

  return {
    routeId, failed, frames,
    fell: frames.some(frame => frame.fallReason !== null),
  };
}

/** 选中方案后，按某个失效岩点逐帧重放成功分支 */
export function replayBranch(plan: DrillPlan, failed: string): Replay {
  const route = routes.find(item => item.id === plan.config.routeId)!;
  const branch = plan.branches.find(item => item.failed === failed);
  if (!branch) throw new Error('方案中不存在该失效分支');
  const start: WorldState = { contacts: { ...route.start }, energy: route.energy };
  const adapt = branch.moves.slice(1);
  return buildFrames(route.id, start, plan.prefix, plan.windowMove, plan.config.windowStep, failed, adapt);
}

/** 重放使某套候选计划被淘汰的局面（窗口步坠落，或公开后无法到顶） */
export function replayElimination(elimination: Elimination, routeId: string): Replay {
  const route = routes.find(item => item.id === routeId)!;
  const start: WorldState = { contacts: { ...route.start }, energy: route.energy };
  return buildFrames(route.id, start, elimination.prefix, elimination.move,
    elimination.prefix.length + 1, elimination.failed, []);
}
