import type { SaveManager } from '../game/saveManager';
import type { BattleModifiers } from '../game/engine';
import type { DifficultyId, StageDef } from '../types/game';
import { CHAPTER_INFO, getStagesByChapter, STAGES } from '../data/maps';
import { DIFFICULTY_LIST, getDifficultyConfig, VARIATION_CONTRACTS } from '../data/difficulties';
import { CLASS_LABELS, OPERATOR_LIST } from '../data/operators';
import { SCALE_LABELS } from '../core/scales';

export interface HubCallbacks {
  onLaunchBattle: (stage: StageDef, squadIds: string[], modifiers: BattleModifiers) => void;
  onUnlockAudio: () => Promise<void>;
}

export class HubView {
  private container: HTMLElement;
  private save: SaveManager;
  private callbacks: HubCallbacks;

  private activeTab: 'campaign' | 'roster' = 'campaign';
  private selectedChapter = 1;
  private selectedStage: StageDef = STAGES[0];
  private selectedDifficulty: DifficultyId = 'normal';
  private selectedContractIds = new Set<string>();

  constructor(container: HTMLElement, save: SaveManager, callbacks: HubCallbacks) {
    this.container = container;
    this.save = save;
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
            <button class="btn ${this.activeTab === 'campaign' ? 'primary' : ''}" data-tab="campaign">🗺 主线战役 (24关)</button>
            <button class="btn ${this.activeTab === 'roster' ? 'primary' : ''}" data-tab="roster">🎸 干员与编队 (${this.save.data.squad.length}/8)</button>
          </nav>
          <div class="hub-currency">
            <span>★ ${totalStars}/${maxStars}</span>
            <span style="color:#fbbf24">◈ ${this.save.data.currency} 结晶</span>
          </div>
        </header>

        <main class="hub-body">
          ${this.activeTab === 'campaign' ? this.renderCampaignTab() : this.renderRosterTab()}
        </main>
      </div>
    `;

    this.container.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as 'campaign' | 'roster';
        this.render();
      });
    });

    if (this.activeTab === 'campaign') {
      this.bindCampaignEvents();
    } else {
      this.bindRosterEvents();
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
      const modifiers: BattleModifiers = {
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
      };
      this.callbacks.onLaunchBattle(this.selectedStage, this.save.data.squad, modifiers);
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
