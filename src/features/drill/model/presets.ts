import { routes } from '../../wall/lib/routes';
import type { DrillConfig } from './types';

/** 每条路线提供三套预设：常规、严苛（更可能无解）、多候选 */
export const presets: Record<string, { name: string; config: DrillConfig }[]> = {
  cedar: [
    { name: '中部把手点失陷（2 选 1）', config: { routeId: 'cedar', windowStep: 3, candidates: ['10', '08'] } },
    { name: '薄边/斜面连锁失陷（3 选 1）', config: { routeId: 'cedar', windowStep: 4, candidates: ['08', '11', '12'] } },
    { name: '四选一封锁（严苛）', config: { routeId: 'cedar', windowStep: 3, candidates: ['10', '08', '04', '09'] } },
  ],
  rift: [
    { name: '中部把手点失陷（2 选 1）', config: { routeId: 'rift', windowStep: 3, candidates: ['10', '08'] } },
    { name: '薄边/斜面连锁失陷（3 选 1）', config: { routeId: 'rift', windowStep: 4, candidates: ['08', '11', '12'] } },
    { name: '四选一封锁（严苛）', config: { routeId: 'rift', windowStep: 3, candidates: ['10', '08', '04', '09'] } },
  ],
  lunar: [
    { name: '中部把手点失陷（2 选 1）', config: { routeId: 'lunar', windowStep: 3, candidates: ['10', '08'] } },
    { name: '薄边/斜面连锁失陷（3 选 1）', config: { routeId: 'lunar', windowStep: 4, candidates: ['08', '11', '12'] } },
    { name: '四选一封锁（严苛）', config: { routeId: 'lunar', windowStep: 3, candidates: ['10', '08', '04', '09'] } },
  ],
};

export function presetList(routeId: string) {
  return presets[routeId] ?? presets[routes[0].id];
}
