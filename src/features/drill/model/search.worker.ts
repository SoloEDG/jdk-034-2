import { searchPlan } from './search';
import type { DrillConfig } from './types';

/** 在独立线程执行规划搜索，避免长时间计算阻塞主线程与演练界面 */
self.onmessage = (event: MessageEvent<DrillConfig>) => {
  const report = searchPlan(event.data);
  (self as unknown as Worker).postMessage(report);
};
