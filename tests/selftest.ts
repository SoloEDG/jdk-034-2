import { strict as assert } from 'node:assert';
import { routes } from '../src/features/wall/lib/routes';
import { applyMove, legalMoves, solveWorld } from '../src/features/drill/model/engine';
import { searchPlan } from '../src/features/drill/model/search';
import { replayBranch, replayElimination } from '../src/features/drill/model/rehearsal';
import type { DrillConfig } from '../src/features/drill/model/types';

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log('  ✓', name);
}

const cedar = routes.find(r => r.id === 'cedar')!;
const startWorld = { contacts: { ...cedar.start }, energy: cedar.energy };

// 1. 普通规则下存在到顶路径（基线）
check('普通规则下可到顶', () => {
  const result = solveWorld(cedar, startWorld, '__none__', {
    budget: { nodes: 0, limit: 200_000 },
  });
  assert.ok(result, '应能找到到顶路径');
  assert.ok(result!.finalEnergy > 0);
  assert.ok(result!.moves.length >= 4);
});

// 2. 失效点承重坠落规则
check('窗口步仍承重失效点即坠落', () => {
  // 起势 rh=04，若令 04 在第 1 步失效，选择一个不离开 04 的动作（动左手），结束后右手仍在 04
  const firstMoves = legalMoves(cedar, startWorld);
  const keepRH = firstMoves.find(m => m.limb !== 'rh');
  assert.ok(keepRH);
  const applied = applyMove(cedar, startWorld, '04', keepRH!);
  assert.ok(applied.fallReason?.includes('04'), '应因承重失效点 04 坠落');
});

// 3. 全覆盖方案：每个失效分支都能到顶，且公开前前缀/窗口动作一致
const config2: DrillConfig = { routeId: 'cedar', windowStep: 3, candidates: ['10', '08'] };
const report = searchPlan(config2);
check('2 选 1 找到全覆盖方案', () => {
  assert.equal(report.status, 'solved');
  assert.equal(report.exhausted, true, '常规规模应能穷尽搜索');
  assert.ok(report.plan);
  assert.equal(report.plan!.branches.length, 2);
  assert.ok(report.plan!.worstEnergy > 0);
  assert.equal(report.plan!.prefix.length, 2, '窗口为第 3 步，前缀应有 2 步');
  for (const branch of report.plan!.branches) {
    assert.equal(branch.moves[0].limb, report.plan!.windowMove.limb);
    assert.equal(branch.moves[0].target, report.plan!.windowMove.target);
    assert.equal(branch.finalEnergy, branch.energyTrail.at(-1));
  }
});

// 4. 演练重放：成功分支不坠落、逐帧到顶；前缀阶段不公开失效点
check('分支演练逐帧重放成功', () => {
  const replay = replayBranch(report.plan!, '10');
  assert.equal(replay.failed, '10');
  assert.equal(replay.fell, false);
  assert.ok(replay.frames.every(f => f.fallReason === null));
  const prefixFrames = replay.frames.filter(f => f.phase === 'prefix');
  assert.ok(prefixFrames.every(f => f.revealed === false && f.failed === null));
  const windowFrame = replay.frames.find(f => f.phase === 'window')!;
  assert.equal(windowFrame.revealed, true);
  assert.equal(windowFrame.failed, '10');
  assert.ok(replay.frames.at(-1)!.reachedTop);
});

// 5. 各分支共用步骤 = 前缀长度 + 1（窗口动作），之后才分叉
check('各分支共用到窗口步结束', () => {
  const plan = report.plan!;
  const shared = plan.prefix.length + 1;
  for (const b of plan.branches) assert.ok(b.moves.length >= shared);
  // 窗口动作之后，两条分支允许不同
  const tails = plan.branches.map(b => JSON.stringify(b.moves.slice(1)));
  // 不强制不同，但至少结构完整
  assert.equal(new Set(plan.branches.map(b => b.failed)).size, 2);
  assert.ok(tails.every(Boolean));
});

// 6. 无解：圈住起势全部四个触点，任何窗口动作都会在该步结束时仍承重某失效点
const impossible: DrillConfig = {
  routeId: 'cedar', windowStep: 1,
  candidates: [cedar.start.lh, cedar.start.rh, cedar.start.lf, cedar.start.rf],
};
const bad = searchPlan(impossible);
check('确实无解时给出 infeasible 且标记 exhausted', () => {
  assert.equal(bad.status, 'infeasible');
  assert.equal(bad.exhausted, true);
  assert.equal(bad.plan, null);
  assert.ok(bad.eliminations.length > 0);
  assert.ok(bad.eliminations.every(e => e.kind === 'window-fall'));
});

// 7. 淘汰重放：每个淘汰证据都能重放出坠落
check('淘汰证据可重放', () => {
  const replay = replayElimination(bad.eliminations[0], 'cedar');
  assert.equal(replay.fell, true);
  assert.ok(replay.frames.some(f => f.fallReason !== null));
});

// 8. 未搜完 vs 确实无解：前缀预算为 0 时应报 cutoff，而非 infeasible
check('预算耗尽时区分 cutoff 与 infeasible', () => {
  const cutoff = searchPlan(config2, 0);
  assert.equal(cutoff.status, 'cutoff');
  assert.equal(cutoff.exhausted, false);
  assert.ok(cutoff.message.includes('尚未搜完'));
});

// 9. 三候选与四候选预设：状态合法、覆盖每个候选；用较浅窗口步控制搜索规模
for (const cfg of [
  { routeId: 'cedar', windowStep: 2, candidates: ['08', '11', '12'] },
  { routeId: 'cedar', windowStep: 2, candidates: ['10', '08', '04', '09'] },
] as DrillConfig[]) {
  const r = searchPlan(cfg);
  check(`${cfg.candidates.length} 候选演习 (${r.status})`, () => {
    assert.ok(['solved', 'infeasible', 'cutoff'].includes(r.status));
    if (r.status === 'solved') {
      assert.equal(new Set(r.plan!.branches.map(b => b.failed)).size, cfg.candidates.length);
      for (const b of r.plan!.branches) {
        const replay = replayBranch(r.plan!, b.failed);
        assert.equal(replay.fell, false);
      }
    }
  });
}

// 10. 配置校验
check('候选数量与非法岩点校验', () => {
  assert.equal(searchPlan({ routeId: 'cedar', windowStep: 1, candidates: ['10'] }).status, 'invalid');
  assert.equal(searchPlan({ routeId: 'cedar', windowStep: 1, candidates: ['10', '10'] }).status, 'invalid');
  assert.equal(searchPlan({ routeId: 'cedar', windowStep: 1, candidates: ['10', 'zz'] }).status, 'invalid');
  assert.equal(searchPlan({ routeId: 'nope', windowStep: 1, candidates: ['10', '08'] }).status, 'invalid');
});

console.log(`\n全部 ${passed} 项自测通过`);
