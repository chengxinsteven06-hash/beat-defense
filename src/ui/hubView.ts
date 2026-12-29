import type { SaveManager } from '../game/saveManager';
import type { RoguelikeManager, RogueNodeType } from '../game/roguelike';
import { ROGUE_ARCHETYPES } from '../game/roguelike';
import { getDailyChallenge } from '../game/dailyChallenge';
import type { BattleModifiers } from '../game/engine';
import type { DifficultyId, StageDef } from '../types/game';
import { CHAPTER_INFO, ENDLESS_STAGE, getStagesByChapter, STAGES } from '../data/maps';
import { DIFFICULTY_LIST, getDifficultyConfig, VARIATION_CONTRACTS } from '../data/difficulties';
import { CLASS_LABELS, getOperatorDef, OPERATOR_LIST } from '../data/operators';
import { SCALE_LABELS } from '../core/scales';

export type HubTab = 'campaign' | 'roguelike' | 'endless' | 'daily' | 'roster';

export interface HubCallbacks {
  onLaunchBattle: (stage: StageDef, squadIds: string[], modifiers: BattleModifiers) => void;
  onUnlockAudio: () => Promise<void>;
}

const NODE_META: Record<RogueNodeType, { icon: string; label: string; color: string }> = {
  combat: { icon: '⚔', label: '常规作战', color: '#38bdf8' },
  elite: { icon: '★', label: '精英遭遇', color: '#f97316' },
  event: { icon: '❓', label: '奇遇事件', color: '#c084fc' },
  shop: { icon: '🛒', label: '巡演补给', color: '#fbbf24' },
  rest: { icon: '⛺', label: '休整营地', color: '#34d399' },
  boss: { icon: '☠', label: '层底首领', color: '#f43f5e' },
};

export class HubView {
  private container: HTMLElement;
  private save: SaveManager;
  private rogue: RoguelikeManager;
  private callbacks: HubCallbacks;

  activeTab: HubTab = 'campaign';
  private selectedChapter = 1;
  private selectedStage: StageDef = STAGES[0];
  private selectedDifficulty: DifficultyId = 'normal';
  private selectedContractIds = new Set<string>();
  private eventFeedback: string | null = null;

  constructor(
    container: HTMLElement,
    save: SaveManager,
    rogue: RoguelikeManager,
    callbacks: HubCallbacks,
  ) {
    this.container = container;
    this.save = save;
    this.rogue = rogue;
    this.callbacks = callbacks;
  }

  render(): void {
    const totalStars = this.save.getTotalStars();
    const maxStars = STAGES.length * 3;

    this.container.innerHTML = `
      <div class="hub-shell">
        <header class="hub-header">
          <div class="hub-brand">
            <h1>🎵 节拍防线 · BEAT DEFENSE</h1>
            <span class="hub-sub">精致像素节奏塔防 · 明日方舟战术 × 实时编曲</span>
          </div>
          <nav class="hub-nav">
            <button class="btn ${this.activeTab === 'campaign' ? 'primary' : ''}" data-tab="campaign">🗺 主线战役</button>
            <button class="btn ${this.activeTab === 'roguelike' ? 'primary' : ''}" data-tab="roguelike">🎲 无尽巡演</button>
            <button class="btn ${this.activeTab === 'endless' ? 'primary' : ''}" data-tab="endless">♾ 无尽模式</button>
            <button class="btn ${this.activeTab === 'daily' ? 'primary' : ''}" data-tab="daily">📅 每日挑战</button>
            <button class="btn ${this.activeTab === 'roster' ? 'primary' : ''}" data-tab="roster">🎸 干员编队 (${this.save.data.squad.length}/8)</button>
          </nav>
          <div class="hub-currency">
            <span>★ ${totalStars}/${maxStars}</span>
            <span style="color:#fbbf24">◈ ${this.save.data.currency} 结晶</span>
          </div>
        </header>

        <main class="hub-body">
          ${this.renderActiveTab()}
        </main>
      </div>
    `;

    this.container.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as HubTab;
        this.eventFeedback = null;
        this.render();
      });
    });

    this.bindActiveTabEvents();
  }

  private renderActiveTab(): string {
    switch (this.activeTab) {
      case 'campaign':
        return this.renderCampaignTab();
      case 'roguelike':
        return this.renderRoguelikeTab();
      case 'endless':
        return this.renderEndlessTab();
      case 'daily':
        return this.renderDailyTab();
      case 'roster':
        return this.renderRosterTab();
    }
  }

  private bindActiveTabEvents(): void {
    switch (this.activeTab) {
      case 'campaign':
        this.bindCampaignEvents();
        break;
      case 'roguelike':
        this.bindRoguelikeEvents();
        break;
      case 'endless':
        this.bindEndlessEvents();
        break;
      case 'daily':
        this.bindDailyEvents();
        break;
      case 'roster':
        this.bindRosterEvents();
        break;
    }
  }

  private renderCampaignTab(): string {
    const stages = getStagesByChapter(this.selectedChapter);
    const chapterMeta = CHAPTER_INFO.find((c) => c.chapter === this.selectedChapter)!;
    const diff = getDifficultyConfig(this.selectedDifficulty);
    const selectedContracts = VARIATION_CONTRACTS.filter((c) => this.selectedContractIds.has(c.id));
    const totalRisk = selectedContracts.reduce((s, c) => s + c.risk, 0);
    const rewardMult = (diff.rewardMult * (1 + totalRisk * 0.12)).toFixed(2);

    return `
      <div class="campaign-layout">
        <section class="campaign-left">
          <div class="chapter-tabs">
            ${CHAPTER_INFO.map(
              (ch) => `
              <button class="btn ${ch.chapter === this.selectedChapter ? 'primary' : ''}" data-chapter="${ch.chapter}">
                Ch.${ch.chapter} ${ch.title.split('·')[1]}
              </button>`,
            ).join('')}
          </div>
          <p class="chapter-desc">${chapterMeta.title} — ${chapterMeta.subtitle}</p>
          <div class="stage-grid">
            ${stages
              .map((st) => {
                const rec = this.save.data.stageRecords[st.id];
                const stars = rec?.stars ?? 0;
                const active = st.id === this.selectedStage.id;
                return `
                  <div class="stage-card ${active ? 'active' : ''} ${st.isBossStage ? 'boss' : ''}" data-stage-id="${st.id}">
                    <div class="stage-card-head">
                      <span class="stage-code">${st.id}</span>
                      <span class="stage-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
                    </div>
                    <div class="stage-title">${st.name.replace(st.id + ' ', '')}</div>
                    <div class="stage-meta">♪ ${st.bpm} BPM · ${SCALE_LABELS[st.scale].name.split(' ')[0]}</div>
                    ${rec ? `<div class="stage-badge">评分 ${rec.bestGrade}${rec.highestRisk > 0 ? ` · 风险${rec.highestRisk}` : ''}</div>` : ''}
                  </div>
                `;
              })
              .join('')}
          </div>
        </section>

        <aside class="prep-panel">
          <div class="prep-header">
            <h2>${this.selectedStage.name}</h2>
            <p>${this.selectedStage.subtitle}</p>
            <div class="prep-tags">
              <span>♪ ${this.selectedStage.bpm} BPM</span>
              <span>🎼 ${this.selectedStage.rootNote} ${SCALE_LABELS[this.selectedStage.scale].name}</span>
              <span>初始 DP ${this.selectedStage.initialDp}</span>
              <span>奖励 ◈${this.selectedStage.rewardCurrency} ×${rewardMult}</span>
            </div>
          </div>

          <div class="prep-section">
            <h3>难度档位</h3>
            <div class="diff-grid">
              ${DIFFICULTY_LIST.map(
                (d) => `
                <button class="diff-btn ${d.id === this.selectedDifficulty ? 'active' : ''}" data-diff="${d.id}" title="${d.description}">
                  ${d.name}
                </button>`,
              ).join('')}
            </div>
            <div class="prep-hint">${diff.description}</div>
          </div>

          <div class="prep-section">
            <h3>变奏合约（总风险 Lv.${totalRisk}）</h3>
            <div class="contract-grid">
              ${VARIATION_CONTRACTS.map((c) => {
                const on = this.selectedContractIds.has(c.id);
                return `
                  <button class="contract-chip ${on ? 'active' : ''}" data-contract="${c.id}" title="${c.description}">
                    <span>${c.name}</span>
                    <span class="risk-tag">+${c.risk}</span>
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div class="prep-section">
            <h3>出战乐队 (${this.save.data.squad.length}/8)</h3>
            <div class="mini-squad">
              ${this.save.data.squad
                .map((id) => {
                  const op = OPERATOR_LIST.find((o) => o.id === id);
                  return op ? `<span class="mini-op" style="border-color:${op.color}">${op.name}</span>` : '';
                })
                .join('')}
            </div>
          </div>

          <button class="btn primary launch-btn" id="btn-launch">▶ 开始作战</button>
        </aside>
      </div>
    `;
  }

  private renderRoguelikeTab(): string {
    const run = this.rogue.run;
    if (!run || (!run.active && !run.victory && !run.defeat)) {
      return `
        <div class="mode-container">
          <div class="mode-hero">
            <h2>🎲 集成战略 · 「无尽巡演」</h2>
            <p>3 层随机分支路线 · 招募券现场组队 · 18 件音乐硬件藏品 · 奇遇事件与层底首领！<br/>历史通关次数：<b>${this.save.data.stats.roguelikeClears}</b></p>
          </div>
          <h3 style="color:#fbbf24;margin-bottom:10px;">选择初始巡演分队：</h3>
          <div class="archetype-grid">
            ${ROGUE_ARCHETYPES.map(
              (a) => `
              <div class="archetype-card">
                <h3>${a.name}</h3>
                <p>${a.description}</p>
                <div class="mini-squad" style="margin:8px 0;">
                  ${a.squad.map((id) => `<span class="mini-op" style="border-color:${getOperatorDef(id).color}">${getOperatorDef(id).name}</span>`).join('')}
                </div>
                <div style="font-size:11px;color:#8ba0c6;margin-bottom:10px;">初始源石锭 ${a.gold} · 目标生命 ${a.lives}</div>
                <button class="btn primary" data-start-rogue="${a.id}" style="width:100%">以此分队启程</button>
              </div>
            `,
            ).join('')}
          </div>
        </div>
      `;
    }

    if (run.victory || run.defeat) {
      return `
        <div class="mode-container" style="text-align:center;">
          <div class="mode-hero">
            <h2>${run.victory ? '🏆 巡演完美谢幕！' : '✖ 巡演中途折戟'}</h2>
            <p>抵达第 ${run.floor} 层 · 清理节点 ${run.nodesCleared} 个 · 收集藏品 ${run.relicIds.length} 件</p>
            <button class="btn primary" id="btn-rogue-reset" style="margin-top:12px;">开启新一次巡演</button>
          </div>
        </div>
      `;
    }

    const selectable = new Set(this.rogue.getSelectableNodeIds());
    const relics = this.rogue.getOwnedRelics();

    // Active sub-panel (reward / event / shop / rest / recruit)
    let subPanel = '';
    if (run.pendingRewards) {
      subPanel = `
        <div class="rogue-modal-box">
          <h3>🎁 战利品三选一</h3>
          <div class="archetype-grid">
            ${run.pendingRewards
              .map(
                (opt, i) => `
              <div class="archetype-card">
                <h4>${opt.label}</h4>
                <p>${opt.description}</p>
                <button class="btn primary" data-claim-reward="${i}">选择此项</button>
              </div>
            `,
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (run.pendingRecruitChoices) {
      subPanel = `
        <div class="rogue-modal-box">
          <h3>🎫 招募新干员加入巡演</h3>
          <div class="archetype-grid">
            ${run.pendingRecruitChoices
              .map((id) => {
                const op = getOperatorDef(id);
                return `
                  <div class="archetype-card">
                    <h4 style="color:${op.color}">${op.name} (${CLASS_LABELS[op.opClass].name})</h4>
                    <p>${op.description}</p>
                    <button class="btn primary" data-pick-recruit="${id}">招募入队</button>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    } else if (run.pendingEvent) {
      subPanel = `
        <div class="rogue-modal-box">
          <h3>❓ 奇遇：${run.pendingEvent.title}</h3>
          <p style="color:#cbd5e1;margin:8px 0 14px;font-size:13px;line-height:1.55;">${run.pendingEvent.story}</p>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${run.pendingEvent.choices
              .map(
                (c, i) => `
              <button class="btn" style="text-align:left;padding:10px;" data-event-choice="${i}">
                <b>${c.label}</b><br/><span style="font-size:11px;color:#8ba0c6">${c.description}</span>
              </button>
            `,
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (run.pendingShop) {
      subPanel = `
        <div class="rogue-modal-box">
          <h3>🛒 巡演补给站（持有源石锭：◈ ${run.gold}）</h3>
          <div class="archetype-grid">
            ${run.pendingShop
              .map(
                (item) => `
              <div class="archetype-card">
                <h4>${item.label}</h4>
                <p>${item.description}</p>
                <button class="btn primary" data-buy-shop="${item.id}" ${item.bought || run.gold < item.cost ? 'disabled' : ''}>
                  ${item.bought ? '已售罄' : `购买 ◈${item.cost}`}
                </button>
              </div>
            `,
              )
              .join('')}
          </div>
          <button class="btn" id="btn-leave-shop" style="margin-top:12px;">离开商店，继续前进 ▶</button>
        </div>
      `;
    } else if (run.pendingRest) {
      subPanel = `
        <div class="rogue-modal-box">
          <h3>⛺ 休整营地</h3>
          <p style="color:#8ba0c6;margin-bottom:12px;font-size:12px;">在迎战首领前选择一项休整方案：</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn primary" id="btn-rest-heal">❤ 恢复 +2 巡演目标生命</button>
            ${run.squad
              .filter((id) => (run.operatorState[id]?.elite ?? 0) === 0)
              .slice(0, 4)
              .map(
                (id) =>
                  `<button class="btn" data-rest-promote="${id}">★ 晋升【${getOperatorDef(id).name}】至精英 I</button>`,
              )
              .join('')}
          </div>
        </div>
      `;
    }

    // Group nodes by column 0..4
    const cols = [0, 1, 2, 3, 4].map((c) =>
      run.nodes.filter((n) => n.col === c).sort((a, b) => a.row - b.row),
    );

    return `
      <div class="mode-container">
        <div class="rogue-status-bar">
          <div class="hud-group">
            <span class="hud-pill bpm">第 ${run.floor}/3 层</span>
            <span class="hud-pill lives">♥ ${run.lives}/${run.maxLives}</span>
            <span class="hud-pill dp">◈ ${run.gold} 源石锭</span>
            <span class="hud-pill">编队 ${run.squad.length}/8</span>
          </div>
          <button class="btn danger" id="btn-rogue-abandon">放弃本次巡演</button>
        </div>

        ${this.eventFeedback ? `<div class="feedback-bar">${this.eventFeedback}</div>` : ''}

        ${subPanel}

        <div class="rogue-map-grid">
          ${cols
            .map(
              (colNodes, cIdx) => `
            <div class="rogue-col">
              <div class="rogue-col-title">${cIdx === 4 ? '首领' : `节点 ${cIdx + 1}`}</div>
              ${colNodes
                .map((n) => {
                  const meta = NODE_META[n.type];
                  const canPick = selectable.has(n.id);
                  const isCurrent = run.currentNodeId === n.id;
                  return `
                    <button
                      class="rogue-node ${canPick ? 'selectable' : ''} ${n.cleared ? 'cleared' : ''} ${isCurrent ? 'current' : ''}"
                      style="border-color:${canPick ? meta.color : ''}"
                      data-rogue-node="${n.id}"
                      ${!canPick ? 'disabled' : ''}
                    >
                      <span class="rogue-node-icon">${meta.icon}</span>
                      <span>${meta.label}</span>
                      ${n.cleared ? '<small style="color:#34d399">✓ 已完成</small>' : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
          `,
            )
            .join('')}
        </div>

        <div class="rogue-bottom-info">
          <div>
            <h4 style="color:#fbbf24;font-size:12px;margin-bottom:6px;">巡演藏品 (${relics.length})</h4>
            <div class="mini-squad">
              ${relics.map((r) => `<span class="mini-op" style="border-color:#c084fc" title="${r.description}">${r.icon} ${r.name}</span>`).join('') || '<span style="color:#64748b;font-size:11px;">暂无</span>'}
            </div>
          </div>
          <div>
            <h4 style="color:#3ee8ff;font-size:12px;margin-bottom:6px;">巡演乐队 (${run.squad.length}/8)</h4>
            <div class="mini-squad">
              ${run.squad
                .map((id) => {
                  const op = getOperatorDef(id);
                  const st = run.operatorState[id];
                  return `<span class="mini-op" style="border-color:${op.color}">${op.name} Lv.${st?.level ?? 5}${st?.elite ? '★' : ''}</span>`;
                })
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderEndlessTab(): string {
    return `
      <div class="mode-container">
        <div class="mode-hero">
          <h2>♾ 无尽模式 · 节拍狂潮</h2>
          <p>敌人波次无限叠加，BPM 将从 108 持续攀升至 185，每 3 波动态切换调式，每 5 波降临章节 Boss！</p>
          <div class="endless-records">
            <div class="hud-pill bpm">历史最高波次：<b>第 ${this.save.data.endlessBestWave} 波</b></div>
            <div class="hud-pill dp">历史最高得分：<b>${this.save.data.endlessBestScore}</b></div>
          </div>
          <div class="prep-section" style="max-width:460px;margin:16px auto;">
            <h3>选择难度</h3>
            <div class="diff-grid">
              ${DIFFICULTY_LIST.map(
                (d) => `<button class="diff-btn ${d.id === this.selectedDifficulty ? 'active' : ''}" data-diff="${d.id}">${d.name}</button>`,
              ).join('')}
            </div>
          </div>
          <button class="btn primary" id="btn-launch-endless" style="padding:10px 28px;font-size:15px;">▶ 开启无尽演习</button>
        </div>
      </div>
    `;
  }

  private renderDailyTab(): string {
    const daily = getDailyChallenge();
    const rec = this.save.data.dailyRecords[daily.dateKey];
    return `
      <div class="mode-container">
        <div class="mode-hero">
          <h2>📅 每日挑战 · ${daily.dateKey}</h2>
          <p>全球统一种子（Seed #${daily.seed.toString(16).toUpperCase().slice(0, 8)}），固定地图与变奏合约，每日刷新！</p>
          <div class="prep-tags" style="justify-content:center;margin:12px 0;">
            <span>地图：${daily.stage.name}</span>
            <span>♪ ${daily.stage.bpm} BPM</span>
            <span>🎼 ${daily.stage.rootNote} ${SCALE_LABELS[daily.stage.scale].name}</span>
            <span style="color:#fda4af">合约总风险 Lv.${daily.totalRisk}</span>
            <span style="color:#fbbf24">奖励 ◈${daily.stage.rewardCurrency}</span>
          </div>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:12px 0;">
            ${daily.contracts
              .map(
                (c) => `
              <div class="archetype-card" style="width:200px;text-align:left;">
                <h4 style="color:#fda4af">${c.name} (+${c.risk})</h4>
                <p style="font-size:11px;">${c.description}</p>
              </div>
            `,
              )
              .join('')}
          </div>
          ${rec ? `<p style="color:#34d399;margin-bottom:10px;">今日最佳：${'★'.repeat(rec.stars)}${'☆'.repeat(3 - rec.stars)} · 得分 ${rec.score}</p>` : ''}
          <button class="btn primary" id="btn-launch-daily" style="padding:10px 28px;font-size:15px;">▶ 挑战今日曲目</button>
        </div>
      </div>
    `;
  }

  private renderRosterTab(): string {
    return `
      <div class="roster-grid">
        ${OPERATOR_LIST.map((op) => {
          const prog = this.save.data.operators[op.id];
          const inSquad = this.save.data.squad.includes(op.id);
          const cls = CLASS_LABELS[op.opClass];
          const lvCost = 40 + prog.level * 18;
          return `
            <div class="roster-card ${inSquad ? 'in-squad' : ''} ${!prog.unlocked ? 'locked' : ''}">
              <div class="roster-top">
                <span style="color:${cls.color}">${cls.icon} ${cls.name} · ${'★'.repeat(op.rarity)}</span>
                <span class="op-cost">DP ${op.cost}</span>
              </div>
              <div class="roster-name" style="color:${op.color}">${op.name} <small>${op.codename}</small></div>
              <div class="roster-desc">${op.description}</div>
              <div class="roster-stats">
                <span>Lv.${prog.level}${prog.elite > 0 ? ' · 精英I' : ''}</span>
                <span>HP ${op.maxHp} · ATK ${op.atk}</span>
              </div>
              <div class="roster-actions">
                ${
                  !prog.unlocked
                    ? `<button class="btn primary" data-unlock="${op.id}" data-cost="${op.unlockCost}">解锁 ◈${op.unlockCost}</button>`
                    : `
                      <button class="btn ${inSquad ? 'primary' : ''}" data-squad="${op.id}">${inSquad ? '✓ 已编队' : '+ 加入编队'}</button>
                      <button class="btn" data-levelup="${op.id}">升级 ◈${lvCost}</button>
                      ${
                        prog.elite === 0
                          ? `<button class="btn" data-promote="${op.id}" ${prog.level < 10 ? 'disabled' : ''}>精英化(Lv10)</button>`
                          : `<button class="btn" data-skill-toggle="${op.id}">技能${prog.selectedSkill}</button>`
                      }
                    `
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  private bindCampaignEvents(): void {
    this.container.querySelectorAll<HTMLElement>('[data-chapter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedChapter = Number(btn.dataset.chapter);
        const list = getStagesByChapter(this.selectedChapter);
        if (list.length > 0) this.selectedStage = list[0];
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-stage-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const st = STAGES.find((s) => s.id === card.dataset.stageId);
        if (st) {
          this.selectedStage = st;
          this.render();
        }
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = btn.dataset.diff as DifficultyId;
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-contract]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.contract!;
        if (this.selectedContractIds.has(id)) this.selectedContractIds.delete(id);
        else this.selectedContractIds.add(id);
        this.render();
      });
    });

    document.getElementById('btn-launch')?.addEventListener('click', async () => {
      await this.callbacks.onUnlockAudio();
      const diff = getDifficultyConfig(this.selectedDifficulty);
      const contracts = VARIATION_CONTRACTS.filter((c) => this.selectedContractIds.has(c.id));
      this.callbacks.onLaunchBattle(this.selectedStage, this.save.data.squad, {
        difficulty: diff.id,
        enemyHpMult: diff.enemyHpMult,
        enemyAtkMult: diff.enemyAtkMult,
        enemyCountMult: diff.enemyCountMult,
        bpmOffset: diff.bpmOffset,
        initialDpOffset: diff.initialDpOffset,
        rewardMult: diff.rewardMult,
        contracts,
        operatorProgress: this.save.data.operators,
        autoSkillDefault: this.save.data.settings.autoSkillDefault,
      });
    });
  }

  private bindRoguelikeEvents(): void {
    this.container.querySelectorAll<HTMLElement>('[data-start-rogue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const run = this.rogue.startNewRun(btn.dataset.startRogue!);
        for (const rId of run.relicIds) this.save.recordRelicDiscovered(rId);
        this.render();
      });
    });

    document.getElementById('btn-rogue-reset')?.addEventListener('click', () => {
      this.rogue.abandonRun();
      this.render();
    });

    document.getElementById('btn-rogue-abandon')?.addEventListener('click', () => {
      this.rogue.abandonRun();
      this.render();
    });

    this.container.querySelectorAll<HTMLElement>('[data-rogue-node]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = this.rogue.enterNode(btn.dataset.rogueNode!);
        if (!res) return;
        if (res.action === 'battle' && this.rogue.run) {
          await this.callbacks.onUnlockAudio();
          const relics = this.rogue.getOwnedRelics();
          const floorMult = 1 + (this.rogue.run.floor - 1) * 0.2;
          this.callbacks.onLaunchBattle(res.stage, this.rogue.run.squad, {
            difficulty: 'normal',
            enemyHpMult: floorMult * (res.isElite ? 1.25 : 1),
            enemyAtkMult: floorMult * (res.isElite ? 1.15 : 1),
            relics,
            operatorProgress: this.rogue.run.operatorState,
            autoSkillDefault: this.save.data.settings.autoSkillDefault,
          });
        } else {
          this.render();
        }
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-claim-reward]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const msg = this.rogue.claimReward(Number(btn.dataset.claimReward));
        if (this.rogue.run) {
          for (const rId of this.rogue.run.relicIds) this.save.recordRelicDiscovered(rId);
        }
        this.eventFeedback = msg;
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-event-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.eventFeedback = this.rogue.resolveEventChoice(Number(btn.dataset.eventChoice));
        if (this.rogue.run) {
          for (const rId of this.rogue.run.relicIds) this.save.recordRelicDiscovered(rId);
        }
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-pick-recruit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rogue.pickRecruit(btn.dataset.pickRecruit!);
        this.render();
      });
    });

    this.container.querySelectorAll<HTMLElement>('[data-buy-shop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rogue.buyShopItem(btn.dataset.buyShop!);
        if (this.rogue.run) {
          for (const rId of this.rogue.run.relicIds) this.save.recordRelicDiscovered(rId);
        }
        this.render();
      });
    });

    document.getElementById('btn-leave-shop')?.addEventListener('click', () => {
      this.rogue.leaveShop();
      this.render();
    });

    document.getElementById('btn-rest-heal')?.addEventListener('click', () => {
      this.rogue.resolveRest('heal');
      this.render();
    });

    this.container.querySelectorAll<HTMLElement>('[data-rest-promote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.rogue.resolveRest('promote', btn.dataset.restPromote);
        this.render();
      });
    });
  }

  private bindEndlessEvents(): void {
    this.container.querySelectorAll<HTMLElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedDifficulty = btn.dataset.diff as DifficultyId;
        this.render();
      });
    });

    document.getElementById('btn-launch-endless')?.addEventListener('click', async () => {
      await this.callbacks.onUnlockAudio();
      const diff = getDifficultyConfig(this.selectedDifficulty);
      this.callbacks.onLaunchBattle(ENDLESS_STAGE, this.save.data.squad, {
        difficulty: diff.id,
        enemyHpMult: diff.enemyHpMult,
        enemyAtkMult: diff.enemyAtkMult,
        bpmOffset: diff.bpmOffset,
        initialDpOffset: diff.initialDpOffset,
        rewardMult: diff.rewardMult,
        operatorProgress: this.save.data.operators,
        autoSkillDefault: this.save.data.settings.autoSkillDefault,
      });
    });
  }

  private bindDailyEvents(): void {
    document.getElementById('btn-launch-daily')?.addEventListener('click', async () => {
      await this.callbacks.onUnlockAudio();
      const daily = getDailyChallenge();
      this.callbacks.onLaunchBattle(daily.stage, this.save.data.squad, {
        difficulty: 'normal',
        contracts: daily.contracts,
        operatorProgress: this.save.data.operators,
        autoSkillDefault: this.save.data.settings.autoSkillDefault,
      });
    });
  }

  private bindRosterEvents(): void {
    this.container.querySelectorAll<HTMLElement>('[data-unlock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.unlockOperator(btn.dataset.unlock!, Number(btn.dataset.cost));
        this.render();
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-squad]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.toggleSquadMember(btn.dataset.squad!);
        this.render();
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-levelup]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.levelUpOperator(btn.dataset.levelup!);
        this.render();
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-promote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.promoteOperator(btn.dataset.promote!);
        this.render();
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-skill-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.skillToggle!;
        const cur = this.save.data.operators[id]?.selectedSkill ?? 1;
        this.save.setOperatorSkill(id, cur === 1 ? 2 : 1);
        this.render();
      });
    });
  }
}
