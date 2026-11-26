<script setup lang="ts">
import { Crosshair, Play, TriangleAlert } from 'lucide-vue-next';
import type { Route } from '../../../shared/types';

const props = defineProps<{
  route: Route;
  windowStep: number;
  candidates: string[];
  presets: { name: string; config: { windowStep: number; candidates: string[] } }[];
  canSearch: boolean;
  searching: boolean;
}>();
const emit = defineEmits<{
  toggle: [id: string];
  preset: [index: number];
  step: [value: number];
  run: [];
}>();

function onStep(event: Event) {
  const value = Number((event.target as HTMLInputElement).value);
  if (value >= 1 && value <= 8) emit('step', value);
}
</script>

<template>
  <section class="console-section drill-config" aria-label="演习配置">
    <h2><Crosshair :size="16" /> 虚拟脱落配置</h2>
    <p class="drill-hint">圈选 2~4 个岩点，系统会在指定动作窗口开始时随机令其中一个失效，该步结束后才公开。</p>

    <label class="step-line">
      <span>失效动作窗口（第几步开始）</span>
      <input type="number" min="1" max="8" :value="windowStep" @change="onStep" />
    </label>

    <div class="preset-line">
      <button v-for="(preset, index) in presets" :key="preset.name" class="preset-chip"
        :class="{ active: preset.config.windowStep === windowStep
          && preset.config.candidates.length === candidates.length
          && preset.config.candidates.every(id => candidates.includes(id)) }"
        @click="emit('preset', index)">
        {{ preset.name }}
      </button>
    </div>

    <div class="candidate-line">
      <span>已圈选 <b>{{ candidates.length }}</b>/4 个岩点</span>
      <div class="candidate-tags">
        <em v-for="id in candidates" :key="id" class="candidate-tag" @click="emit('toggle', id)">{{ id }} ✕</em>
        <span v-if="!candidates.length" class="muted-small">在岩壁上点选岩点</span>
      </div>
    </div>

    <p v-if="candidates.length === 1" class="drill-warning"><TriangleAlert :size="14" /> 至少圈选 2 个岩点</p>
    <button class="execute drill-run" :disabled="!canSearch" @click="emit('run')">
      {{ searching ? '搜索中…' : '生成全覆盖分支计划' }} <Play :size="16" />
    </button>
  </section>
</template>
