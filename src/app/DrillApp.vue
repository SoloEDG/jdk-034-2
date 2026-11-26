<script setup lang="ts">
import { computed } from 'vue';
import { Crosshair, Mountain } from 'lucide-vue-next';
import { routes } from '../features/wall/lib/routes';
import { grip } from '../features/wall/lib/holds';
import { ClimberPose } from '../features/limbs';
import { useDrill, useRehearsal } from '../features/drill';
import type { HoldKind, Limb } from '../shared/types';
import DrillConfigPanel from '../features/drill/ui/DrillConfigPanel.vue';
import DrillReportPanel from '../features/drill/ui/DrillReportPanel.vue';
import RehearsalPlayer from '../features/drill/ui/RehearsalPlayer.vue';

const drill = useDrill();
const rehearsal = useRehearsal();

const holdStates = computed<Record<string, string>>(() => {
  const states: Record<string, string> = {};
  for (const hold of drill.route.value.holds) {
    const isCandidate = drill.candidates.value.includes(hold.id);
    states[hold.id] = isCandidate ? 'candidate' : 'idle';
  }
  const frame = rehearsal.frame.value;
  if (frame) {
    for (const id of Object.values(frame.after.contacts)) states[id] = 'occupied';
    if (frame.failed) states[frame.failed] = frame.revealed ? 'dead' : 'candidate';
    states[frame.move.target] = 'target';
  }
  return states;
});

const shownContacts = computed(() => rehearsal.frame.value?.after.contacts ?? drill.route.value.start);
const selectedLimb = computed<Limb>(() => rehearsal.frame.value?.move.limb ?? 'lh');

const holdShapes: Record<HoldKind, string> = {
  jug: 'M-18 1Q-19-11-6-13L10-11Q23-9 18 4L10 12-9 11Q-18 10-18 1Z',
  edge: 'M-20 3-15-7 9-11 21-4 13 8-15 10Z',
  slope: 'M-21 2Q-10-20 12-10Q25-5 16 8Q2 18-18 9Z',
  step: 'M-15 3-10-8 10-7 15 3 3 10-13 9Z',
};
const wallCaption = computed(() => {
  if (rehearsal.frame.value) {
    return rehearsal.frame.value.fallReason ? '坠落局面'
      : rehearsal.frame.value.reachedTop ? '到顶'
        : `第 ${rehearsal.frame.value.step} 步 · ${rehearsal.frame.value.revealed ? `岩点 ${rehearsal.frame.value.failed} 已失效` : '失效未公开'}`;
  }
  return `圈选候选岩点（${drill.candidates.value.length}/4）`;
});

function onHold(id: string) {
  if (rehearsal.replay.value) return;
  if (drill.stage.value === 'configure') drill.toggleCandidate(id);
}
function openBranch(failed: string) {
  if (drill.report.value?.plan) rehearsal.loadBranch(drill.report.value.plan, failed);
}
function openElimination(index: number) {
  const elim = drill.report.value?.eliminations[index];
  if (elim) rehearsal.loadElimination(elim, drill.routeId.value);
}
const routeName = computed(() => routes.find(r => r.id === drill.routeId.value)?.name ?? '');
</script>

<template>
  <header class="masthead">
    <div class="brand"><span class="brand-icon"><Mountain :size="24" /></span><strong>CRUX</strong><span>虚拟脱落演习</span></div>
    <div class="top-status"><i></i> 不可预知支点失效 · 分支规划</div>
  </header>

  <main class="workspace drill-workspace">
    <div class="dashboard drill-dashboard">
      <aside class="routes" aria-label="岩壁路线">
        <h2><Crosshair :size="17" /> 选择路线</h2>
        <button v-for="r in routes" :key="r.id" class="route-button" :class="{ current: r.id === drill.routeId.value }"
          :style="{ '--route': r.color }" @click="drill.chooseRoute(r.id)">
          <span class="grade">{{ r.grade }}</span>
          <span class="route-caption"><b>{{ r.name }}</b><small>仰角 {{ r.tilt }}° · {{ r.holds.length }} 点</small></span>
        </button>
      </aside>

      <section class="wall" :style="{ '--route': drill.route.value.color }">
        <div class="wall-top">
          <div><span class="wall-meta">{{ drill.route.value.grade }} · {{ drill.route.value.tilt }}°</span><h1>{{ routeName }}</h1></div>
        </div>
        <svg viewBox="0 0 720 555" class="wall-graphics" aria-label="攀岩落点图">
          <defs>
            <pattern id="bolts-drill" width="36" height="36" patternUnits="userSpaceOnUse">
              <circle cx="7" cy="6" r="1.4" fill="#152b28" opacity=".5" />
            </pattern>
            <filter id="wall-grain-drill"><feTurbulence type="fractalNoise" baseFrequency=".69" numOctaves="2" stitchTiles="stitch" /></filter>
          </defs>
          <rect width="720" height="555" fill="#304b42" />
          <path d="M0 0H173L203 218 82 432 0 386ZM173 0H512L456 195 203 218ZM512 0H720V276L592 312 456 195Z" fill="#3b5a4c" />
          <path d="M0 386 82 432 203 218 456 195 407 422 263 555H0ZM592 312 720 276V555H523L407 422 456 195Z" fill="#456253" />
          <path d="M82 432 263 555M203 218 407 422 592 312M173 0 203 218 456 195 512 0M407 422 523 555" fill="none" stroke="#72907b" opacity=".35" stroke-width="2" />
          <rect width="720" height="555" fill="url(#bolts-drill)" />
          <rect width="720" height="555" opacity=".13" filter="url(#wall-grain-drill)" pointer-events="none" />
          <path d="M69 530H656" stroke="#b5c5ad" stroke-width="1" stroke-dasharray="5 6" opacity=".55" />
          <text x="73" y="518" class="wall-axis">起攀线</text>

          <g v-for="hold in drill.route.value.holds" :key="hold.id" class="hold" :class="holdStates[hold.id]"
            :transform="`translate(${hold.x} ${hold.y})`" role="button" tabindex="0"
            :aria-label="`岩点 ${hold.id} ${grip[hold.kind].name}`"
            @click="onHold(hold.id)" @keydown.enter.prevent="onHold(hold.id)" @keydown.space.prevent="onHold(hold.id)">
            <circle r="26" fill="transparent" />
            <circle v-if="hold.id === drill.route.value.finish || holdStates[hold.id] === 'target' || holdStates[hold.id] === 'candidate'"
              class="hold-ring" r="23" />
            <path class="hold-shape" :transform="`rotate(${hold.angle})`" :d="holdShapes[hold.kind]" />
            <text y="4" class="hold-number">{{ hold.id }}</text>
          </g>

          <ClimberPose :route="drill.route.value" :contacts="shownContacts" :selected="selectedLimb"
            :attempted="rehearsal.frame.value?.fallReason ? rehearsal.frame.value.move.target : undefined" />
        </svg>
        <div class="wall-bottom"><Crosshair :size="15" /> <span>{{ wallCaption }}</span></div>
      </section>

      <aside class="console drill-console" aria-label="演习控制台">
        <DrillConfigPanel v-if="drill.stage.value === 'configure'" :route="drill.route.value"
          :window-step="drill.windowStep.value" :candidates="drill.candidates.value" :presets="drill.presets.value"
          :can-search="drill.canSearch.value" :searching="drill.searching.value"
          @toggle="drill.toggleCandidate" @preset="i => drill.applyPreset(drill.presets.value[i])"
          @step="v => (drill.windowStep.value = v)" @run="drill.run" />
        <DrillReportPanel v-else-if="drill.report.value" :report="drill.report.value"
          @branch="openBranch" @elimination="openElimination" @back="drill.backToConfigure" />
      </aside>
    </div>

    <RehearsalPlayer v-if="rehearsal.replay.value" :frames="rehearsal.frames.value"
      :frame-index="rehearsal.frameIndex.value" :frame="rehearsal.frame.value"
      :at-start="rehearsal.atStart.value" :at-end="rehearsal.atEnd.value" :kind="rehearsal.kind.value"
      :failed="rehearsal.replay.value.failed"
      @next="rehearsal.next" @prev="rehearsal.prev" @reset="rehearsal.reset" @close="rehearsal.close" />
  </main>
</template>
