import type { OperatorProgress, RelicDef, StageDef } from '../types/game';
import { SeededRng } from '../core/rng';
import { RELICS, getRelicById } from '../data/relics';
import { ROGUELIKE_EVENTS, type RoguelikeEventDef } from '../data/roguelikeEvents';
import { OPERATOR_LIST } from '../data/operators';
import { STAGES } from '../data/maps';

const ROGUE_SAVE_KEY = 'beat_defense_rogue_v1';

export type RogueNodeType = 'combat' | 'elite' | 'event' | 'shop' | 'rest' | 'boss';

export interface RogueNode {
  id: string;
  floor: number;
  col: number; // 0..4
  row: number; // 0..2
  type: RogueNodeType;
  stageId?: string;
  eventId?: string;
  nextIds: string[];
  cleared: boolean;
}

export interface RogueRewardOption {
  kind: 'relic' | 'recruit' | 'promote';
  relicId?: string;
  operatorId?: string;
  label: string;
  description: string;
}

export interface RogueShopItem {
  id: string;
  kind: 'relic' | 'recruit' | 'heal';
  relicId?: string;
  operatorId?: string;
  label: string;
  description: string;
  cost: number;
  bought: boolean;
}

export interface RogueStarterArchetype {
  id: string;
  name: string;
  description: string;
  squad: string[];
  starterRelicId: string;
  gold: number;
  lives: number;
}

export const ROGUE_ARCHETYPES: RogueStarterArchetype[] = [
  {
    id: 'balanced',
    name: '均衡交响乐团',
    description: '攻守兼备的标准四重奏，携带【黄金指挥棒】开局 DP 充裕。',
    squad: ['drummer', 'bastion', 'hawkeye', 'canticle'],
    starterRelicId: 'golden_baton',
    gold: 60,
    lives: 5,
  },
  {
    id: 'electro',
    name: '电音爆破小队',
    description: '法术控场为核心，携带【失真踏板】术师火力爆炸。',
    squad: ['drummer', 'tesla', 'frost', 'venom'],
    starterRelicId: 'distortion_pedal',
    gold: 55,
    lives: 4,
  },
  {
    id: 'heavy_metal',
    name: '重金属壁垒',
    description: '暴力近战与重炮压阵，携带【古老铜钟】全员身板厚实。',
    squad: ['blade', 'bastion', 'mortar', 'canticle'],
    starterRelicId: 'brass_bell',
    gold: 50,
    lives: 5,
  },
];

export interface RoguelikeRunState {
  active: boolean;
  seed: number;
  floor: number; // 1..3
  gold: number;
  lives: number;
  maxLives: number;
  squad: string[];
  operatorState: Record<string, OperatorProgress>;
  relicIds: string[];
  nodes: RogueNode[];
  currentNodeId: string | null;
  pendingNodeId: string | null;
  pendingRewards: RogueRewardOption[] | null;
  pendingEvent: RoguelikeEventDef | null;
  pendingShop: RogueShopItem[] | null;
  pendingRest: boolean;
  pendingRecruitChoices: string[] | null;
  victory: boolean;
  defeat: boolean;
  nodesCleared: number;
}

export class RoguelikeManager {
  run: RoguelikeRunState | null = null;

  constructor() {
    this.run = this.load();
  }

  private getStorage(): Storage | null {
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  load(): RoguelikeRunState | null {
    const st = this.getStorage();
    if (!st) return null;
    try {
      const raw = st.getItem(ROGUE_SAVE_KEY);
      return raw ? (JSON.parse(raw) as RoguelikeRunState) : null;
    } catch {
      return null;
    }
  }

  save(): void {
    const st = this.getStorage();
    if (!st) return;
    try {
      if (this.run) st.setItem(ROGUE_SAVE_KEY, JSON.stringify(this.run));
      else st.removeItem(ROGUE_SAVE_KEY);
    } catch { /* ignore */ }
  }

  abandonRun(): void {
    this.run = null;
    this.save();
  }

  startNewRun(archetypeId: string, seed = Date.now()): RoguelikeRunState {
    const arch = ROGUE_ARCHETYPES.find((a) => a.id === archetypeId) ?? ROGUE_ARCHETYPES[0];
    const opState: Record<string, OperatorProgress> = {};
    for (const op of OPERATOR_LIST) {
      opState[op.id] = {
        unlocked: arch.squad.includes(op.id),
        level: 5,
        exp: 0,
        elite: 0,
        selectedSkill: 1,
      };
    }

    const nodes = this.generateFloorMap(1, seed);
    this.run = {
      active: true,
      seed,
      floor: 1,
      gold: arch.gold,
      lives: arch.lives,
      maxLives: arch.lives,
      squad: [...arch.squad],
      operatorState: opState,
      relicIds: [arch.starterRelicId],
      nodes,
      currentNodeId: null,
      pendingNodeId: null,
      pendingRewards: null,
      pendingEvent: null,
      pendingShop: null,
      pendingRest: false,
      pendingRecruitChoices: null,
      victory: false,
      defeat: false,
      nodesCleared: 0,
    };
    this.save();
    return this.run;
  }

  generateFloorMap(floor: number, baseSeed: number): RogueNode[] {
    const rng = new SeededRng(baseSeed + floor * 7919);
    const chapterStages = STAGES.filter((s) => s.chapter === floor && !s.isBossStage);
    const bossStage = STAGES.find((s) => s.chapter === floor && s.isBossStage) ?? STAGES[7];

    const nodes: RogueNode[] = [];
    const byCol: RogueNode[][] = [[], [], [], [], []];

    // Col 0: 2 starter combats
    for (let r = 0; r < 2; r++) {
      const n: RogueNode = {
        id: `f${floor}_c0_r${r}`,
        floor,
        col: 0,
        row: r,
        type: 'combat',
        stageId: rng.pick(chapterStages).id,
        nextIds: [],
        cleared: false,
      };
      nodes.push(n);
      byCol[0].push(n);
    }

    // Cols 1..3: 3 branching nodes per column
    const poolCol1: RogueNodeType[] = ['combat', 'event', 'combat', 'shop'];
    const poolCol2: RogueNodeType[] = ['elite', 'event', 'shop', 'combat'];
    const poolCol3: RogueNodeType[] = ['rest', 'elite', 'shop', 'event'];
    const pools = [poolCol1, poolCol2, poolCol3];

    for (let c = 1; c <= 3; c++) {
      for (let r = 0; r < 3; r++) {
        let type: RogueNodeType = rng.pick(pools[c - 1]);
        if (c === 3 && r === 1) type = 'rest'; // Guarantee one rest before boss
        const n: RogueNode = {
          id: `f${floor}_c${c}_r${r}`,
          floor,
          col: c,
          row: r,
          type,
          stageId: type === 'combat' || type === 'elite' ? rng.pick(chapterStages).id : undefined,
          eventId: type === 'event' ? rng.pick(ROGUELIKE_EVENTS).id : undefined,
          nextIds: [],
          cleared: false,
        };
        nodes.push(n);
        byCol[c].push(n);
      }
    }

    // Col 4: Floor Boss
    const bossNode: RogueNode = {
      id: `f${floor}_c4_r1`,
      floor,
      col: 4,
      row: 1,
      type: 'boss',
      stageId: bossStage.id,
      nextIds: [],
      cleared: false,
    };
    nodes.push(bossNode);
    byCol[4].push(bossNode);

    // Connect columns cleanly
    for (let c = 0; c < 4; c++) {
      const cur = byCol[c];
      const nxt = byCol[c + 1];
      for (let i = 0; i < cur.length; i++) {
        for (let j = 0; j < nxt.length; j++) {
          if (Math.abs(cur[i].row - nxt[j].row) <= 1 || nxt.length === 1) {
            cur[i].nextIds.push(nxt[j].id);
          }
        }
        if (cur[i].nextIds.length === 0) {
          cur[i].nextIds.push(nxt[0].id);
        }
      }
    }

    return nodes;
  }

  getSelectableNodeIds(): string[] {
    if (!this.run || !this.run.active || this.run.victory || this.run.defeat) return [];
    if (this.run.pendingRewards || this.run.pendingEvent || this.run.pendingShop || this.run.pendingRest || this.run.pendingRecruitChoices) {
      return [];
    }
    if (!this.run.currentNodeId) {
      return this.run.nodes.filter((n) => n.col === 0).map((n) => n.id);
    }
    const cur = this.run.nodes.find((n) => n.id === this.run!.currentNodeId);
    return cur ? cur.nextIds : [];
  }

  getOwnedRelics(): RelicDef[] {
    if (!this.run) return [];
    return this.run.relicIds.map((id) => getRelicById(id)).filter((r): r is RelicDef => Boolean(r));
  }

  enterNode(nodeId: string): { action: 'battle'; stage: StageDef; isElite: boolean; isBoss: boolean } | { action: 'ui' } | null {
    if (!this.run) return null;
    if (!this.getSelectableNodeIds().includes(nodeId)) return null;
    const node = this.run.nodes.find((n) => n.id === nodeId);
    if (!node) return null;

    this.run.pendingNodeId = nodeId;

    if (node.type === 'combat' || node.type === 'elite' || node.type === 'boss') {
      const base = STAGES.find((s) => s.id === node.stageId) ?? STAGES[0];
      const stage: StageDef = {
        ...base,
        id: `rogue_${node.id}`,
        name: `[巡演 F${node.floor}] ${node.type === 'elite' ? '★精英 ' : node.type === 'boss' ? '☠首领 ' : ''}${base.name}`,
        maxLives: this.run.lives,
        isRoguelike: true,
      };
      this.save();
      return { action: 'battle', stage, isElite: node.type === 'elite', isBoss: node.type === 'boss' };
    }

    if (node.type === 'event') {
      this.run.pendingEvent =
        ROGUELIKE_EVENTS.find((e) => e.id === node.eventId) ?? ROGUELIKE_EVENTS[0];
      this.save();
      return { action: 'ui' };
    }

    if (node.type === 'shop') {
      this.run.pendingShop = this.generateShopItems();
      this.save();
      return { action: 'ui' };
    }

    if (node.type === 'rest') {
      this.run.pendingRest = true;
      this.save();
      return { action: 'ui' };
    }

    return null;
  }

  completeBattleNode(victory: boolean, leaks: number): { runCompleted: boolean; crystalsReward: number } {
    if (!this.run || !this.run.pendingNodeId) return { runCompleted: false, crystalsReward: 0 };
    const node = this.run.nodes.find((n) => n.id === this.run!.pendingNodeId);
    if (!node) return { runCompleted: false, crystalsReward: 0 };

    this.run.lives = Math.max(0, this.run.lives - leaks);
    if (!victory || this.run.lives <= 0) {
      this.run.defeat = true;
      this.run.active = false;
      const crystals = 80 + this.run.nodesCleared * 35;
      this.save();
      return { runCompleted: false, crystalsReward: crystals };
    }

    node.cleared = true;
    this.run.currentNodeId = node.id;
    this.run.pendingNodeId = null;
    this.run.nodesCleared += 1;
    const goldGain = node.type === 'boss' ? 75 : node.type === 'elite' ? 50 : 32;
    this.run.gold += goldGain;

    // Floor boss cleared!
    if (node.type === 'boss') {
      if (this.run.floor >= 3) {
        this.run.victory = true;
        this.run.active = false;
        this.save();
        return { runCompleted: true, crystalsReward: 650 };
      } else {
        this.run.floor += 1;
        this.run.lives = Math.min(this.run.maxLives, this.run.lives + 1);
        this.run.nodes = this.generateFloorMap(this.run.floor, this.run.seed);
        this.run.currentNodeId = null;
        this.run.pendingRewards = this.generatePostBattleRewards(true);
        this.save();
        return { runCompleted: false, crystalsReward: 0 };
      }
    }

    this.run.pendingRewards = this.generatePostBattleRewards(node.type === 'elite');
    this.save();
    return { runCompleted: false, crystalsReward: 0 };
  }

  private generatePostBattleRewards(guaranteedRare: boolean): RogueRewardOption[] {
    if (!this.run) return [];
    const rng = new SeededRng(this.run.seed + this.run.nodesCleared * 313 + this.run.gold);
    const options: RogueRewardOption[] = [];

    // Option 1: Unowned Relic
    const unownedRelics = RELICS.filter((r) => !this.run!.relicIds.includes(r.id));
    const filteredRelics = guaranteedRare
      ? unownedRelics.filter((r) => r.rarity !== 'common')
      : unownedRelics;
    const relicPool = filteredRelics.length > 0 ? filteredRelics : unownedRelics;
    if (relicPool.length > 0) {
      const r = rng.pick(relicPool);
      options.push({
        kind: 'relic',
        relicId: r.id,
        label: `${r.icon} 藏品：${r.name}`,
        description: r.description,
      });
    }

    // Option 2: Recruit new operator not in squad
    const unrecruited = OPERATOR_LIST.filter((o) => !this.run!.squad.includes(o.id));
    if (unrecruited.length > 0 && this.run.squad.length < 8) {
      const op = rng.pick(unrecruited);
      options.push({
        kind: 'recruit',
        operatorId: op.id,
        label: `🎫 招募券：${op.name}`,
        description: `${op.description}（加入巡演编队）`,
      });
    }

    // Option 3: Promote or boost an existing squad member (or second relic)
    const promotable = this.run.squad.filter((id) => (this.run!.operatorState[id]?.elite ?? 0) === 0);
    if (promotable.length > 0) {
      const pid = rng.pick(promotable);
      const op = OPERATOR_LIST.find((o) => o.id === pid)!;
      options.push({
        kind: 'promote',
        operatorId: op.id,
        label: `★ 晋升券：${op.name} → 精英 I`,
        description: `立即晋升【${op.name}】至精英 I 并等级 +3，解锁二技能！`,
      });
    } else if (unownedRelics.length > 1) {
      const r2 = rng.pick(unownedRelics.filter((r) => r.id !== options[0]?.relicId));
      if (r2) {
        options.push({
          kind: 'relic',
          relicId: r2.id,
          label: `${r2.icon} 藏品：${r2.name}`,
          description: r2.description,
        });
      }
    }

    return options;
  }

  claimReward(index: number): string | null {
    if (!this.run || !this.run.pendingRewards) return null;
    const opt = this.run.pendingRewards[index];
    if (!opt) return null;

    let msg = '';
    if (opt.kind === 'relic' && opt.relicId) {
      this.run.relicIds.push(opt.relicId);
      msg = `获得藏品【${opt.label}】`;
    } else if (opt.kind === 'recruit' && opt.operatorId) {
      if (!this.run.squad.includes(opt.operatorId) && this.run.squad.length < 8) {
        this.run.squad.push(opt.operatorId);
        this.run.operatorState[opt.operatorId] = {
          unlocked: true,
          level: 5 + this.run.floor * 2,
          exp: 0,
          elite: 0,
          selectedSkill: 1,
        };
      }
      msg = `招募【${opt.label}】加入编队`;
    } else if (opt.kind === 'promote' && opt.operatorId) {
      const st = this.run.operatorState[opt.operatorId];
      if (st) {
        st.elite = 1;
        st.level = Math.min(30, st.level + 3);
        st.selectedSkill = 2;
      }
      msg = `干员晋升成功！`;
    }

    this.run.pendingRewards = null;
    this.save();
    return msg;
  }

  resolveEventChoice(choiceIndex: number): string {
    if (!this.run || !this.run.pendingEvent || !this.run.pendingNodeId) return '';
    const choice = this.run.pendingEvent.choices[choiceIndex];
    if (!choice) return '';
    const ef = choice.effect;

    if (ef.goldDelta && ef.goldDelta < 0 && this.run.gold < Math.abs(ef.goldDelta)) {
      return '源石锭不足，无法选择此项！';
    }

    const notes: string[] = [];
    if (ef.goldDelta) {
      this.run.gold = Math.max(0, this.run.gold + ef.goldDelta);
      notes.push(`源石锭 ${ef.goldDelta > 0 ? '+' : ''}${ef.goldDelta}`);
    }
    if (ef.livesDelta) {
      this.run.lives = Math.max(1, Math.min(this.run.maxLives + 2, this.run.lives + ef.livesDelta));
      notes.push(`生命 ${ef.livesDelta > 0 ? '+' : ''}${ef.livesDelta}`);
    }
    if (ef.grantRandomRelic) {
      const unowned = RELICS.filter((r) => !this.run!.relicIds.includes(r.id));
      if (unowned.length > 0) {
        const rng = new SeededRng(this.run.seed + this.run.nodesCleared * 97 + choiceIndex);
        const picked = rng.pick(unowned);
        this.run.relicIds.push(picked.id);
        notes.push(`获得藏品【${picked.name}】`);
      }
    }
    if (ef.promoteRandom) {
      const candidates = this.run.squad.filter((id) => (this.run!.operatorState[id]?.elite ?? 0) === 0);
      const targetId = candidates[0] ?? this.run.squad[0];
      if (targetId && this.run.operatorState[targetId]) {
        this.run.operatorState[targetId].elite = 1;
        this.run.operatorState[targetId].level += 3;
        this.run.operatorState[targetId].selectedSkill = 2;
        const op = OPERATOR_LIST.find((o) => o.id === targetId);
        notes.push(`【${op?.name ?? targetId}】晋升精英 I`);
      }
    }

    const node = this.run.nodes.find((n) => n.id === this.run!.pendingNodeId);
    if (node) node.cleared = true;
    this.run.currentNodeId = this.run.pendingNodeId;
    this.run.pendingNodeId = null;
    this.run.nodesCleared += 1;
    this.run.pendingEvent = null;

    if (ef.grantRecruit) {
      const avail = OPERATOR_LIST.filter((o) => !this.run!.squad.includes(o.id)).slice(0, 3);
      if (avail.length > 0 && this.run.squad.length < 8) {
        this.run.pendingRecruitChoices = avail.map((o) => o.id);
      }
    }

    this.save();
    return notes.join(' · ') || '事件已结束';
  }

  pickRecruit(opId: string): void {
    if (!this.run || !this.run.pendingRecruitChoices) return;
    if (!this.run.squad.includes(opId) && this.run.squad.length < 8) {
      this.run.squad.push(opId);
      this.run.operatorState[opId] = {
        unlocked: true,
        level: 5 + this.run.floor * 2,
        exp: 0,
        elite: 0,
        selectedSkill: 1,
      };
    }
    this.run.pendingRecruitChoices = null;
    this.save();
  }

  private generateShopItems(): RogueShopItem[] {
    if (!this.run) return [];
    const rng = new SeededRng(this.run.seed + this.run.nodesCleared * 521);
    const items: RogueShopItem[] = [];

    const unowned = rng.shuffle(RELICS.filter((r) => !this.run!.relicIds.includes(r.id))).slice(0, 2);
    for (const r of unowned) {
      items.push({
        id: `shop_relic_${r.id}`,
        kind: 'relic',
        relicId: r.id,
        label: `${r.icon} ${r.name}`,
        description: r.description,
        cost: r.cost,
        bought: false,
      });
    }

    const availOps = rng.shuffle(OPERATOR_LIST.filter((o) => !this.run!.squad.includes(o.id)));
    if (availOps.length > 0 && this.run.squad.length < 8) {
      const op = availOps[0];
      items.push({
        id: `shop_op_${op.id}`,
        kind: 'recruit',
        operatorId: op.id,
        label: `🎫 招募：${op.name}`,
        description: op.description,
        cost: 45,
        bought: false,
      });
    }

    items.push({
      id: 'shop_heal',
      kind: 'heal',
      label: '❤ 声波修复包',
      description: '恢复 +2 点巡演目标生命。',
      cost: 30,
      bought: false,
    });

    return items;
  }

  buyShopItem(itemId: string): boolean {
    if (!this.run || !this.run.pendingShop) return false;
    const item = this.run.pendingShop.find((i) => i.id === itemId);
    if (!item || item.bought || this.run.gold < item.cost) return false;

    this.run.gold -= item.cost;
    item.bought = true;
    if (item.kind === 'relic' && item.relicId) {
      this.run.relicIds.push(item.relicId);
    } else if (item.kind === 'recruit' && item.operatorId && this.run.squad.length < 8) {
      this.run.squad.push(item.operatorId);
      this.run.operatorState[item.operatorId] = {
        unlocked: true,
        level: 5 + this.run.floor * 2,
        exp: 0,
        elite: 0,
        selectedSkill: 1,
      };
    } else if (item.kind === 'heal') {
      this.run.lives = Math.min(this.run.maxLives + 2, this.run.lives + 2);
    }
    this.save();
    return true;
  }

  leaveShop(): void {
    if (!this.run || !this.run.pendingNodeId) return;
    const node = this.run.nodes.find((n) => n.id === this.run!.pendingNodeId);
    if (node) node.cleared = true;
    this.run.currentNodeId = this.run.pendingNodeId;
    this.run.pendingNodeId = null;
    this.run.nodesCleared += 1;
    this.run.pendingShop = null;
    this.save();
  }

  resolveRest(action: 'heal' | 'promote', opId?: string): void {
    if (!this.run || !this.run.pendingNodeId) return;
    if (action === 'heal') {
      this.run.lives = Math.min(this.run.maxLives + 2, this.run.lives + 2);
    } else if (action === 'promote') {
      const target = opId ?? this.run.squad[0];
      const st = this.run.operatorState[target];
      if (st) {
        st.elite = 1;
        st.level = Math.min(30, st.level + 3);
        st.selectedSkill = 2;
      }
    }
    const node = this.run.nodes.find((n) => n.id === this.run!.pendingNodeId);
    if (node) node.cleared = true;
    this.run.currentNodeId = this.run.pendingNodeId;
    this.run.pendingNodeId = null;
    this.run.nodesCleared += 1;
    this.run.pendingRest = false;
    this.save();
  }
}
