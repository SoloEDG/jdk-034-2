import { computed, ref } from 'vue';
import { replayBranch, replayElimination, type Replay } from './rehearsal';
import type { DrillPlan, Elimination } from './types';

export type ReplayKind = 'branch' | 'elimination';

export function useRehearsal() {
  const replay = ref<Replay | null>(null);
  const kind = ref<ReplayKind>('branch');
  const frameIndex = ref(0);

  const frames = computed(() => replay.value?.frames ?? []);
  const frame = computed(() => frames.value[frameIndex.value] ?? null);
  const atEnd = computed(() => frames.value.length > 0 && frameIndex.value >= frames.value.length - 1);
  const atStart = computed(() => frameIndex.value === 0);

  function loadBranch(plan: DrillPlan, failed: string) {
    replay.value = replayBranch(plan, failed);
    kind.value = 'branch';
    frameIndex.value = 0;
  }
  function loadElimination(elimination: Elimination, routeId: string) {
    replay.value = replayElimination(elimination, routeId);
    kind.value = 'elimination';
    frameIndex.value = 0;
  }
  function next() {
    if (!atEnd.value) frameIndex.value++;
  }
  function prev() {
    if (!atStart.value) frameIndex.value--;
  }
  function reset() {
    frameIndex.value = 0;
  }
  function close() {
    replay.value = null;
    frameIndex.value = 0;
  }

  return {
    replay, kind, frameIndex, frames, frame, atEnd, atStart,
    loadBranch, loadElimination, next, prev, reset, close,
  };
}
