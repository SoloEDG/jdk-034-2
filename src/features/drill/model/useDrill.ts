import { computed, ref } from 'vue';
import { routes } from '../../wall/lib/routes';
import { searchPlan } from './search';
import { presetList } from './presets';
import type { DrillConfig, SearchReport } from './types';

export type DrillStage = 'configure' | 'report';

export function useDrill() {
  const routeId = ref(routes[0].id);
  const windowStep = ref(3);
  const candidates = ref<string[]>([]);
  const searching = ref(false);
  const report = ref<SearchReport | null>(null);
  const stage = ref<DrillStage>('configure');

  const route = computed(() => routes.find(item => item.id === routeId.value) ?? routes[0]);
  const presets = computed(() => presetList(routeId.value));
  const config = computed<DrillConfig>(() => ({
    routeId: routeId.value,
    windowStep: windowStep.value,
    candidates: [...candidates.value],
  }));
  const canSearch = computed(() => candidates.value.length >= 2 && candidates.value.length <= 4 && !searching.value);

  function chooseRoute(id: string) {
    routeId.value = id;
    candidates.value = [];
    report.value = null;
    stage.value = 'configure';
  }
  function toggleCandidate(id: string) {
    if (searching.value) return;
    const index = candidates.value.indexOf(id);
    if (index >= 0) candidates.value.splice(index, 1);
    else if (candidates.value.length < 4) candidates.value.push(id);
  }
  function applyPreset(preset: { config: DrillConfig }) {
    windowStep.value = preset.config.windowStep;
    candidates.value = [...preset.config.candidates];
  }
  function run() {
    if (!canSearch.value) return;
    searching.value = true;
    const query = config.value;
    let settled = false;
    const finish = (result: SearchReport) => {
      if (settled) return;
      settled = true;
      report.value = result;
      searching.value = false;
      stage.value = 'report';
    };
    try {
      // Web Worker 后台搜索，避免长计算冻结界面；构造失败时回退到同步搜索
      const worker = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<SearchReport>) => {
        finish(event.data);
        worker.terminate();
      };
      worker.onerror = () => {
        worker.terminate();
        finish(searchPlan(query));
      };
      worker.postMessage(query);
    } catch {
      finish(searchPlan(query));
    }
  }
  function backToConfigure() {
    stage.value = 'configure';
  }

  return {
    routeId, route, windowStep, candidates, presets, config, canSearch,
    searching, report, stage,
    chooseRoute, toggleCandidate, applyPreset, run, backToConfigure,
  };
}
