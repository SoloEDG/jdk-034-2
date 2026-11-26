<script setup lang="ts">
import { computed } from 'vue';
import { BadgeCheck, CirclePlay, FlaskConical, OctagonX, SearchCode, TimerReset, TriangleAlert } from 'lucide-vue-next';
import { limbNames } from '../../limbs';
import type { SearchReport } from '../model/types';

const props = defineProps<{ report: SearchReport }>();
const emit = defineEmits<{
  branch: [failed: string];
  elimination: [index: number];
  back: [];
}>();

const plan = computed(() => props.report.plan);
const sharedSteps = computed(() => (plan.value ? plan.value.prefix.length + 1 : 0));
const statusMeta = computed(() => {
  switch (props.report.status) {
    case 'solved':
      return { icon: BadgeCheck, tone: 'ok', text: '已找到全覆盖方案' };
    case 'infeasible':
      return { icon: OctagonX, tone: 'bad', text: '确实无解（搜索已穷尽）' };
    case 'cutoff':
      return { icon: TimerReset, tone: 'warn', text: '尚未搜完（预算截断，不能断言无解）' };
    default:
      return { icon: SearchCode, tone: 'muted', text: '待搜索' };
  }
});
const moveText = (move: { limb: keyof typeof limbNames; target: string }) => `${limbNames[move.limb]}→${move.target}`;
</script>

<template>
  <section class="console-section drill-report" aria-label="规划结果">
    <h2><FlaskConical :size="16" /> 分支计划结果</h2>

    <div class="status-banner" :class="statusMeta.tone">
      <component :is="statusMeta.icon" :size="17" />
      <div>
        <b>{{ statusMeta.text }}</b>
        <small>{{ report.message }}</small>
      </div>
    </div>

    <dl class="report-stats">
      <div><dt>尝试窗口动作</dt><dd>{{ report.triedWindowMoves }}</dd></div>
      <div><dt>展开节点</dt><dd>{{ report.nodesExpanded.toLocaleString() }}</dd></div>
      <div><dt>搜索完整性</dt><dd>{{ report.exhausted ? '已穷尽' : '被截断' }}</dd></div>
    </dl>

    <template v-if="plan">
      <div class="plan-summary">
        <div class="summary-card highlight">
          <span>最差到顶剩余体力</span>
          <b>{{ plan.worstEnergy }}</b>
        </div>
        <div class="summary-card">
          <span>各分支共用至第几步</span>
          <b>第 {{ sharedSteps }} 步</b>
          <small>含 {{ plan.prefix.length }} 步前缀 + 窗口动作</small>
        </div>
      </div>

      <div class="shared-prefix">
        <h3>公开前共用动作（所有局面相同）</h3>
        <ol class="move-chips">
          <li v-for="(move, i) in plan.prefix" :key="'p' + i">
            <span class="step-no">{{ i + 1 }}</span>{{ moveText(move) }}
          </li>
          <li class="window-chip">
            <span class="step-no">{{ plan.prefix.length + 1 }}</span>{{ moveText(plan.windowMove) }}
            <em>窗口动作 · 步末公开</em>
          </li>
        </ol>
      </div>

      <div class="branch-list">
        <h3>公开后分支（同一时刻、不同支点失效）</h3>
        <button v-for="branch in plan.branches" :key="branch.failed" class="branch-card"
          @click="emit('branch', branch.failed)">
          <div class="branch-head">
            <b>岩点 {{ branch.failed }} 失效</b>
            <CirclePlay :size="16" />
          </div>
          <div class="branch-meta">
            <span>到顶体力 <b>{{ branch.finalEnergy }}</b></span>
            <span>{{ branch.moves.length }} 步</span>
          </div>
          <div class="branch-trail">
            <em v-for="(energy, i) in branch.energyTrail" :key="i" :class="{ low: energy <= 20 }">{{ energy }}</em>
          </div>
        </button>
      </div>
    </template>

    <div v-else-if="report.eliminations.length" class="elimination-block">
      <h3><TriangleAlert :size="15" /> 使候选计划被淘汰的局面（可重放）</h3>
      <p class="muted-small">共 {{ report.eliminations.length }} 条淘汰证据，以下列出前 8 条。</p>
      <button v-for="(elim, index) in report.eliminations.slice(0, 8)" :key="index" class="elim-card"
        @click="emit('elimination', index)">
        <span class="elim-badge" :data-kind="elim.kind">
          {{ elim.kind === 'window-fall' ? '窗口坠落' : elim.kind === 'no-route' ? '无法到顶' : '未证明' }}
        </span>
        <span class="elim-text">岩点 {{ elim.failed }} 失效 · 第 {{ elim.step }} 步 · {{ moveText(elim.move) }}</span>
      </button>
    </div>

    <button class="review-button drill-back" @click="emit('back')">返回调整配置</button>
  </section>
</template>
