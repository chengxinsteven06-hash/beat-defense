import type { SaveManager } from '../game/saveManager';
import type { RoguelikeManager, RogueNodeType } from '../game/roguelike';
import { ROGUE_ARCHETYPES } from '../game/roguelike';
import { getDailyChallenge } from '../game/dailyChallenge';
import type { BattleModifiers } from '../game/engine';
import type { DifficultyId, StageDef } from '../types/game';
import { CHAPTER_INFO, ENDLESS_STAGE, getStagesByChapter, STAGES } from '../data/maps';
import { DIFFICULTY_LIST, getDifficultyConfig, VARIATION_CONTRACTS } from '../data/difficulties';
import { CLASS_LABELS, getOperatorDef, OPERATOR_LIST } from '../data/operators';
import { ENEMY_LIST } from '../data/enemies';
import { RELICS } from '../data/relics';
import { ACHIEVEMENTS } from '../data/achievements';
import { getEnemyDataUrl, getOperatorDataUrl } from '../render/pixelSprites';
import { SCALE_LABELS } from '../core/scales';

export type HubTab =
  | 'campaign'
  | 'roguelike'
  | 'endless'
  | 'daily'
  | 'roster'
  | 'codex'
  | 'achievements'
  | 'settings';

export interface HubCallbacks {
  onLaunchBattle: (stage: StageDef, squadIds: string[], modifiers: BattleModifiers) => void;
  onUnlockAudio: () => Promise<void>;
  onPreviewOperatorSound: (opId: string) => Promise<void>;
  onSettingsChanged: () => void;
  onCheckAchievements: () => string[];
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

  showTitleScreen = true;
  activeTab: HubTab = 'campaign';
  private codexSubTab: 'operators' | 'enemies' | 'relics' = 'operators';
  private selectedChapter = 1;
  private selectedStage: StageDef = STAGES[0];
  private selectedDifficulty: DifficultyId = 'normal';
  private selectedContractIds = new Set<string>();
  private eventFeedback: string | null = null;
  private toastMessage: string | null = null;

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

  showToast(msg: string): void {
    this.toastMessage = msg;
    this.render();
  }

  render(): void {
    if (this.showTitleScreen) {
      this.renderTitleScreen();
      return;
    }

    const totalStars = this.save.getTotalStars();
    const maxStars = STAGES.length * 3;
    const achUnlocked = Object.values(this.save.data.achievements).filter(Boolean).length;

    this.container.innerHTML = `
      <div class="hub-shell">
        <header class="hub-header">
          <div class="hub-brand">
            <h1>🎵 节拍防线 · BEAT DEFENSE</h1>
            <span class="hub-sub">精致像素节奏塔防 · 明日方舟战术 × 实时编曲</span>
          </div>
          <nav class="hub-nav">
            <button class="btn ${this.activeTab === 'campaign' ? 'primary' : ''}" data-tab="campaign">🗺 主线</button>
            <button class="btn ${this.activeTab === 'roguelike' ? 'primary' : ''}" data-tab="roguelike">🎲 无尽巡演</button>
            <button class="btn ${this.activeTab === 'endless' ? 'primary' : ''}" data-tab="endless">♾ 无尽</button>
            <button class="btn ${this.activeTab === 'daily' ? 'primary' : ''}" data-tab="daily">📅 每日</button>
            <button class="btn ${this.activeTab === 'roster' ? 'primary' : ''}" data-tab="roster">🎸 干员 (${this.save.data.squad.length}/8)</button>
            <button class="btn ${this.activeTab === 'codex' ? 'primary' : ''}" data-tab="codex">📖 图鉴</button>
            <button class="btn ${this.activeTab === 'achievements' ? 'primary' : ''}" data-tab="achievements">🏆 成就 (${achUnlocked}/${ACHIEVEMENTS.length})</button>
            <button class="btn ${this.activeTab === 'settings' ? 'primary' : ''}" data-tab="settings">⚙ 设置</button>
          </nav>
          <div class="hub-currency">
            <span>★ ${totalStars}/${maxStars}</span>
            <span style="color:#fbbf24">◈ ${this.save.data.currency}</span>
          </div>
        </header>

        ${this.toastMessage ? `<div class="hub-toast">${this.toastMessage}</div>` : ''}

        <main class="hub-body">
          ${this.renderActiveTab()}
        </main>
      </div>
    `;

    this.container.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as HubTab;
        this.eventFeedback = null;
        this.toastMessage = null;
        this.render();
      });
    });

    this.bindActiveTabEvents();
  }

  private renderTitleScreen(): void {
    const featuredOps = ['drummer', 'blade', 'bastion', 'hawkeye', 'tesla', 'canticle', 'frost', 'laser'];
    this.container.innerHTML = `
      <div class="title-screen">
        <div class="title-card">
          <div class="title-eq">
            ${Array.from({ length: 16 }, (_, i) => `<span class="eq-bar" style="animation-delay:${(i * 0.08).toFixed(2)}s"></span>`).join('')}
          </div>
          <div class="title-badge">ARKNIGHTS × RHYTHM PIXEL TOWER DEFENSE</div>
          <h1 class="title-logo">🎵 节拍防线 · BEAT DEFENSE</h1>
          <p class="title-sub">部署干员守住防线，每位干员都在节拍上攻击并奏响独特音色——你的阵容就是你的编曲。</p>
          <div class="title-sprites">
            ${featuredOps
              .map((id) => {
                const url = getOperatorDataUrl(id);
                return url ? `<img class="pixel-img title-sprite" src="${url}" alt="${id}" />` : '';
              })
              .join('')}
          </div>
          <div class="title-stats">
            <span>12 名独立音色干员</span>
            <span>·</span>
            <span>24 关 3 章节主线 + 3 首领</span>
            <span>·</span>
            <span>集成战略肉鸽 + 无尽 + 每日挑战</span>
          </div>
          <div style="display:flex;gap:12px;justify-content:center;margin-top:20px;flex-wrap:wrap;">
            <button class="btn primary" id="btn-enter-hub" style="padding:12px 34px;font-size:15px;">▶ 进入指挥大厅（激活音频）</button>
            <button class="btn" id="btn-quick-start" style="padding:12px 22px;font-size:14px;">⚡ 快速开始 1-1</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-enter-hub')?.addEventListener('click', async () => {
      await this.callbacks.onUnlockAudio();
      this.showTitleScreen = false;
      this.render();
    });

    document.getElementById('btn-quick-start')?.addEventListener('click', async () => {
      await this.callbacks.onUnlockAudio();
      this.showTitleScreen = false;
      this.callbacks.onLaunchBattle(STAGES[0], this.save.data.squad, {
        difficulty: 'normal',
        operatorProgress: this.save.data.operators,
        autoSkillDefault: this.save.data.settings.autoSkillDefault,
      });
    });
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
      case 'codex':
        return this.renderCodexTab();
      case 'achievements':
        return this.renderAchievementsTab();
      case 'settings':
        return this.renderSettingsTab();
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
      case 'codex':
        this.bindCodexEvents();
        break;
      case 'settings':
        this.bindSettingsEvents();
        break;
      default:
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
          <h3 style="color:#fbbf24;margin-bottom:4px;">选择初始巡演分队：</h3>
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
        <div class="mode-hero" style="text-align:center;">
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
        <div class="mode-hero" style="text-align:center;">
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
              <div class="archetype-card" style="width:210px;text-align:left;">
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
          const spriteUrl = getOperatorDataUrl(op.id);
          const activeSkill = prog.selectedSkill === 2 && prog.elite >= 1 ? op.skill2 : op.skill1;
          return `
            <div class="roster-card ${inSquad ? 'in-squad' : ''} ${!prog.unlocked ? 'locked' : ''}">
              <div class="roster-top">
                <span style="color:${cls.color}">${cls.icon} ${cls.name} · ${'★'.repeat(op.rarity)}</span>
                <span class="op-cost">DP ${op.cost}</span>
              </div>
              <div style="display:flex;align-items:center;gap:10px;">
                ${spriteUrl ? `<img class="pixel-img roster-sprite" src="${spriteUrl}" alt="${op.name}" />` : ''}
                <div>
                  <div class="roster-name" style="color:${op.color}">${op.name} <small>${op.codename}</small></div>
                  <div style="font-size:11px;color:#cbd5e1;">Lv.${prog.level}${prog.elite > 0 ? ' · <b style="color:#fbbf24">精英I</b>' : ''} · HP ${op.maxHp} · ATK ${op.atk}</div>
                </div>
              </div>
              <div class="roster-desc">${op.description}</div>
              <div style="font-size:10px;color:#93c5fd;background:#0a1326;padding:5px 7px;border-radius:4px;">
                当前技能：<b>${activeSkill.name}</b> — ${activeSkill.description}
              </div>
              <div class="roster-actions">
                <button class="btn" data-preview-sound="${op.id}" title="试听干员合成音色">🔊</button>
                ${
                  !prog.unlocked
                    ? `<button class="btn primary" data-unlock="${op.id}" data-cost="${op.unlockCost}">解锁 ◈${op.unlockCost}</button>`
                    : `
                      <button class="btn ${inSquad ? 'primary' : ''}" data-squad="${op.id}">${inSquad ? '✓ 已编队' : '+ 加入编队'}</button>
                      <button class="btn" data-levelup="${op.id}">升级 ◈${lvCost}</button>
                      ${
                        prog.elite === 0
                          ? `<button class="btn" data-promote="${op.id}" ${prog.level < 10 ? 'disabled' : ''}>精英化(Lv10/◈350)</button>`
                          : `<button class="btn" data-skill-toggle="${op.id}">切技能 (S${prog.selectedSkill})</button>`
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

  private renderCodexTab(): string {
    return `
      <div class="mode-container">
        <div class="chapter-tabs">
          <button class="btn ${this.codexSubTab === 'operators' ? 'primary' : ''}" data-codex-sub="operators">🎸 干员与音色图鉴 (12)</button>
          <button class="btn ${this.codexSubTab === 'enemies' ? 'primary' : ''}" data-codex-sub="enemies">👾 敌方与首领图鉴 (${this.save.data.discoveredEnemies.length}/${ENEMY_LIST.length})</button>
          <button class="btn ${this.codexSubTab === 'relics' ? 'primary' : ''}" data-codex-sub="relics">🎛 巡演藏品图鉴 (${this.save.data.discoveredRelics.length}/${RELICS.length})</button>
        </div>

        ${
          this.codexSubTab === 'operators'
            ? `<div class="roster-grid">
                ${OPERATOR_LIST.map((op) => {
                  const spriteUrl = getOperatorDataUrl(op.id);
                  const cls = CLASS_LABELS[op.opClass];
                  return `
                    <div class="roster-card">
                      <div class="roster-top">
                        <span style="color:${cls.color}">${cls.icon} ${cls.name} · 音色 [${op.soundProfile.toUpperCase()}]</span>
                        <button class="btn primary" data-preview-sound="${op.id}">🔊 试听</button>
                      </div>
                      <div style="display:flex;align-items:center;gap:10px;">
                        ${spriteUrl ? `<img class="pixel-img roster-sprite" src="${spriteUrl}" />` : ''}
                        <div>
                          <div class="roster-name" style="color:${op.color}">${op.name}</div>
                          <div style="font-size:11px;color:#8ba0c6">节拍间隔：每 ${op.attackStepInterval} 步 · ${op.damageType.toUpperCase()}</div>
                        </div>
                      </div>
                      <div class="roster-desc">${op.description}</div>
                      <div style="font-size:10px;color:#cbd5e1;background:#0a1326;padding:6px;border-radius:4px;">
                        <div><b>S1 ${op.skill1.name}</b>: ${op.skill1.description}</div>
                        <div style="margin-top:4px;color:#fde68a"><b>S2 ${op.skill2.name}</b> (精英I): ${op.skill2.description}</div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
            : this.codexSubTab === 'enemies'
              ? `<div class="roster-grid">
                  ${ENEMY_LIST.map((en) => {
                    const known = this.save.data.discoveredEnemies.includes(en.id) || en.traits.includes('boss');
                    const spriteUrl = getEnemyDataUrl(en.id);
                    return `
                      <div class="roster-card ${en.traits.includes('boss') ? 'boss-codex' : ''}">
                        <div style="display:flex;align-items:center;gap:10px;">
                          ${spriteUrl ? `<img class="pixel-img roster-sprite" src="${spriteUrl}" style="${!known ? 'filter:brightness(0.15)' : ''}" />` : ''}
                          <div>
                            <div class="roster-name" style="color:${en.color}">${known ? en.name : '??? 未遭遇单位'}</div>
                            <div style="font-size:11px;color:#8ba0c6">HP ${en.maxHp} · ATK ${en.atk} · DEF ${en.def} · RES ${en.res}</div>
                          </div>
                        </div>
                        <div class="roster-desc">${known ? en.description : '在主线或无尽模式中遭遇后解锁详细情报。'}</div>
                        ${en.bossPhase2 ? `<div style="font-size:10px;color:#fda4af">二阶段：BPM → ${en.bossPhase2.newBpm} · ${SCALE_LABELS[en.bossPhase2.newScale].name}</div>` : ''}
                      </div>
                    `;
                  }).join('')}
                </div>`
              : `<div class="roster-grid">
                  ${RELICS.map((r) => {
                    const seen = this.save.data.discoveredRelics.includes(r.id);
                    return `
                      <div class="roster-card">
                        <div class="roster-top">
                          <span style="color:#c084fc">${r.rarity.toUpperCase()}</span>
                          <span style="color:${seen ? '#34d399' : '#64748b'}">${seen ? '✓ 已收集' : '未发现'}</span>
                        </div>
                        <div class="roster-name">${r.icon} ${r.name}</div>
                        <div class="roster-desc">${r.description}</div>
                        <div style="font-size:10px;color:#64748b;font-style:italic;">${r.flavor}</div>
                      </div>
                    `;
                  }).join('')}
                </div>`
        }
      </div>
    `;
  }

  private renderAchievementsTab(): string {
    const unlockedCount = ACHIEVEMENTS.filter((a) => this.save.data.achievements[a.id]).length;
    return `
      <div class="mode-container">
        <div class="mode-hero" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <h2>🏆 成就殿堂</h2>
            <p>达成里程碑自动发放声波结晶奖励！总击杀 ${this.save.data.stats.totalKills} · 累计 PERFECT 技能 ${this.save.data.stats.totalPerfectSkills}</p>
          </div>
          <div class="hud-pill dp">完成度 ${unlockedCount} / ${ACHIEVEMENTS.length} (${Math.round((unlockedCount / ACHIEVEMENTS.length) * 100)}%)</div>
        </div>
        <div class="roster-grid">
          ${ACHIEVEMENTS.map((ach) => {
            const done = Boolean(this.save.data.achievements[ach.id]);
            return `
              <div class="roster-card ${done ? 'in-squad' : 'locked'}">
                <div class="roster-top">
                  <span style="font-size:18px;">${ach.icon}</span>
                  <span class="op-cost">${done ? '✓ 已领取' : `◈ +${ach.reward}`}</span>
                </div>
                <div class="roster-name" style="color:${done ? '#34d399' : '#cbd5e1'}">${ach.name}</div>
                <div class="roster-desc">${ach.description}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  private renderSettingsTab(): string {
    const s = this.save.data.settings;
    return `
      <div class="mode-container" style="max-width:760px;">
        <div class="prep-panel">
          <h2 style="color:#3ee8ff;font-size:18px;">⚙ 音频、画面与存档设置</h2>

          <div class="setting-row">
            <label>主音量 (${Math.round(s.masterVolume * 100)}%)</label>
            <input type="range" id="set-master" min="0" max="100" value="${Math.round(s.masterVolume * 100)}" />
          </div>
          <div class="setting-row">
            <label>干员音色音量 (${Math.round(s.sfxVolume * 100)}%)</label>
            <input type="range" id="set-sfx" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" />
          </div>
          <div class="setting-row">
            <label>伴奏底鼓音量 (${Math.round(s.backingVolume * 100)}%)</label>
            <input type="range" id="set-backing" min="0" max="100" value="${Math.round(s.backingVolume * 100)}" />
          </div>

          <div class="setting-row">
            <label>默认开启干员技能自动释放（休闲模式）</label>
            <button class="btn ${s.autoSkillDefault ? 'primary' : ''}" id="set-autoskill">${s.autoSkillDefault ? '开启' : '关闭'}</button>
          </div>
          <div class="setting-row">
            <label>显示跳动伤害数字</label>
            <button class="btn ${s.showDamageNumbers ? 'primary' : ''}" id="set-dmgnum">${s.showDamageNumbers ? '开启' : '关闭'}</button>
          </div>
          <div class="setting-row">
            <label>屏幕震动反馈</label>
            <button class="btn ${s.screenShake ? 'primary' : ''}" id="set-shake">${s.screenShake ? '开启' : '关闭'}</button>
          </div>

          <div style="border-top:1px solid #24375c;padding-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" id="btn-export-save">💾 导出存档 JSON</button>
            <button class="btn" id="btn-import-save">📂 导入存档 JSON</button>
            <button class="btn danger" id="btn-reset-save">🗑 重置全部进度</button>
          </div>
        </div>

        <div class="prep-panel">
          <h3 style="color:#fbbf24;">📘 战术操作速查</h3>
          <p style="font-size:12px;color:#8ba0c6;line-height:1.7;">
            1. <b>部署与朝向</b>：点击底部干员卡 → 点击高亮地块（近战放地面，远程放高台）→ 拖动鼠标选择朝向松开即可部署。<br/>
            2. <b>节拍与编曲</b>：每拍自动回复 1 点 DP；点击已部署干员可微调其「编曲拍点偏移」，打造属于你的节奏律动。<br/>
            3. <b>卡拍技能 PERFECT</b>：SP 满后点击干员按 <code>Space</code> 或点击技能按钮，当底部节拍指示条重合中心线时释放，伤害/效果额外 <b>+20%</b>！<br/>
            4. <b>职业克制</b>：重甲怕法术（特斯拉/激光/毒雾）；法抗怕物理（鹰眼/剑舞/迫击炮）；隐身需近战阻挡或冰晶/毒雾显形；爆破音箱建议远程击杀。
          </p>
        </div>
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
        this.callbacks.onCheckAchievements();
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
    this.container.querySelectorAll<HTMLElement>('[data-preview-sound]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onPreviewOperatorSound(btn.dataset.previewSound!);
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-unlock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.save.unlockOperator(btn.dataset.unlock!, Number(btn.dataset.cost))) {
          const unlocked = this.callbacks.onCheckAchievements();
          if (unlocked.length > 0) this.toastMessage = `🏆 解锁成就：${unlocked.join('、')}`;
        }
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
        if (this.save.promoteOperator(btn.dataset.promote!).ok) {
          const unlocked = this.callbacks.onCheckAchievements();
          if (unlocked.length > 0) this.toastMessage = `🏆 解锁成就：${unlocked.join('、')}`;
        }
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

  private bindCodexEvents(): void {
    this.container.querySelectorAll<HTMLElement>('[data-codex-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.codexSubTab = btn.dataset.codexSub as 'operators' | 'enemies' | 'relics';
        this.render();
      });
    });
    this.container.querySelectorAll<HTMLElement>('[data-preview-sound]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onPreviewOperatorSound(btn.dataset.previewSound!);
      });
    });
  }

  private bindSettingsEvents(): void {
    const s = this.save.data.settings;
    document.getElementById('set-master')?.addEventListener('input', (e) => {
      s.masterVolume = Number((e.target as HTMLInputElement).value) / 100;
      this.save.save();
      this.callbacks.onSettingsChanged();
    });
    document.getElementById('set-sfx')?.addEventListener('input', (e) => {
      s.sfxVolume = Number((e.target as HTMLInputElement).value) / 100;
      this.save.save();
      this.callbacks.onSettingsChanged();
    });
    document.getElementById('set-backing')?.addEventListener('input', (e) => {
      s.backingVolume = Number((e.target as HTMLInputElement).value) / 100;
      this.save.save();
      this.callbacks.onSettingsChanged();
    });
    document.getElementById('set-autoskill')?.addEventListener('click', () => {
      s.autoSkillDefault = !s.autoSkillDefault;
      this.save.save();
      this.callbacks.onSettingsChanged();
      this.render();
    });
    document.getElementById('set-dmgnum')?.addEventListener('click', () => {
      s.showDamageNumbers = !s.showDamageNumbers;
      this.save.save();
      this.callbacks.onSettingsChanged();
      this.render();
    });
    document.getElementById('set-shake')?.addEventListener('click', () => {
      s.screenShake = !s.screenShake;
      this.save.save();
      this.callbacks.onSettingsChanged();
      this.render();
    });
    document.getElementById('btn-export-save')?.addEventListener('click', () => {
      const blob = new Blob([this.save.exportJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'beat-defense-save.json';
      a.click();
      URL.revokeObjectURL(url);
      this.showToast('💾 已导出存档文件 beat-defense-save.json');
    });
    document.getElementById('btn-import-save')?.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        file.text().then((txt) => {
          const ok = this.save.importJson(txt);
          this.callbacks.onSettingsChanged();
          this.showToast(ok ? '✓ 存档导入成功！' : '✖ 存档格式无效');
        });
      };
      input.click();
    });
    document.getElementById('btn-reset-save')?.addEventListener('click', () => {
      if (window.confirm('确定要清空所有进度、干员等级与成就吗？')) {
        this.save.reset();
        this.rogue.abandonRun();
        this.callbacks.onSettingsChanged();
        this.showToast('已重置存档。');
      }
    });
  }
}
