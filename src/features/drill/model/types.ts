import type { Contacts, Move } from '../../../shared/types';

/** 一次虚拟脱落演习的配置：在哪一步、从哪几个被圈出的岩点里随机失效一个 */
export interface DrillConfig {
  routeId: string;
  /** 1 起算：失效发生在第 windowStep 步开始时 */
  windowStep: number;
  /** 被圈出的候选岩点（2~4 个），系统随机令其中一个失效 */
  candidates: string[];
}

/** 搜索过程中某个假想局面（对应某个失效岩点）的世界状态 */
export interface WorldState {
  contacts: Contacts;
  energy: number;
}

/** 一条完整分支：某个岩点失效后，从窗口动作到顶的全过程 */
export interface BranchPlan {
  failed: string;
  /** 含窗口动作（index 0）与公开后的适应动作，公开前前缀不在此列 */
  moves: Move[];
  /** 每一步结束后的体力，长度与 moves 相同 */
  energyTrail: number[];
  finalEnergy: number;
}

/** 全覆盖分支计划：每个候选失效岩点都有一条可到顶分支 */
export interface DrillPlan {
  config: DrillConfig;
  /** 公开前所有局面共用的前缀动作（第 1 步至第 windowStep-1 步） */
  prefix: Move[];
  /** 窗口动作：公开前选定，对所有局面相同 */
  windowMove: Move;
  branches: BranchPlan[];
  /** 最差分支的到顶剩余体力 */
  worstEnergy: number;
  /** 最长分支的动作数 */
  maxMoves: number;
}

export type SearchStatus = 'idle' | 'searching' | 'solved' | 'infeasible' | 'cutoff' | 'invalid';

/** 候选计划被淘汰的证据，用于重放 */
export interface Elimination {
  /** 被淘汰的窗口动作（连同其前缀） */
  prefix: Move[];
  move: Move;
  /** 在哪个失效局面下被淘汰 */
  failed: string;
  kind: 'window-fall' | 'no-route' | 'cutoff';
  detail: string;
  /** 发生在第几步（1 起算） */
  step: number;
}

export interface SearchReport {
  status: SearchStatus;
  plan: DrillPlan | null;
  /** 尝试过的窗口动作数 */
  triedWindowMoves: number;
  /** 展开的搜索节点数 */
  nodesExpanded: number;
  budget: number;
  /** 搜索空间是否已穷尽（true 才能在无方案时断言确实无解） */
  exhausted: boolean;
  eliminations: Elimination[];
  message: string;
}
