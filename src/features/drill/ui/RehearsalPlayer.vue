<script setup lang="ts">
import { computed } from 'vue';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Flag, RotateCcw, X } from 'lucide-vue-next';
import { limbNames } from '../../limbs';
import type { RehearsalFrame } from '../model/rehearsal';
import type { ReplayKind } from '../model/useRehearsal';

const props = defineProps<{
  frames: RehearsalFrame[];
  frameIndex: number;
  frame: RehearsalFrame | null;
  atStart: boolean;
  atEnd: boolean;
  kind: ReplayKind;
  failed: string;
}>();
const emit = defineEmits<{ next: []; prev: []; reset: []; close: [] }>();

const phaseName = computed(() => {
  if (!props.frame) return '';
  return props.frame.phase === 'prefix' ? '公开前 · 共用前缀'
    : props.frame.phase === 'window' ? '动作窗口 · 失效公开'
      : '公开后 · 分支适应';
});
const moveText = (move: RehearsalFrame['move']) => `${limbNames[move.limb]}→${move.target}`;
</script>

<template>
  <section class="rehearsal" aria-label="脱落演练回放">
    <header class="rehearsal-head">
      <div>
        <b>{{ kind === 'elimination' ? '淘汰局面重放' : '分支演练' }} · 岩点 {{ failed }} 失效</b>
        <small>{{ phaseName }}</small>
      </div>
      <button class="icon-button" aria-label="关闭回放" @click="emit('close')"><X :size="18" /></button>
    </header>

    <div v-if="frame" class="rehearsal-body">
      <div class="reveal-line" :class="{ revealed: frame.revealed }">
        <component :is="frame.revealed ? Eye : EyeOff" :size="16" />
        {{ frame.revealed ? `失效岩点已公开：${frame.failed}` : '失效岩点尚未公开（各局面看到的情况相同）' }}
      </div>

      <div class="frame-move">
        <span class="step-no">{{ frame.step }}</span>
        <b>{{ moveText(frame.move) }}</b>
        <span class="frame-energy">体力 {{ frame.before.energy }} → {{ frame.after.energy }}</span>
      </div>

      <div v-if="frame.fallReason" class="frame-fall">
        <Flag :size="16" /> 坠落：{{ frame.fallReason }}
      </div>
      <div v-else-if="frame.reachedTop" class="frame-top">
        <Flag :size="16" /> 到顶成功，剩余体力 {{ frame.after.energy }}
      </div>
    </div>

    <footer class="rehearsal-nav">
      <button class="icon-button" :disabled="atStart" aria-label="上一步" @click="emit('prev')"><ChevronLeft :size="18" /></button>
      <span class="frame-counter">{{ frameIndex + 1 }} / {{ frames.length }}</span>
      <button class="icon-button" :disabled="atEnd" aria-label="下一步" @click="emit('next')"><ChevronRight :size="18" /></button>
      <button class="icon-button" aria-label="回到开头" @click="emit('reset')"><RotateCcw :size="17" /></button>
    </footer>
  </section>
</template>
