import {
  MissionObjectiveDefinition,
  MissionObjectiveId,
  MissionObjectiveState,
} from './types';

export interface ObjectiveProgressEvents {
  infiltrated: boolean;
  enemiesNeutralized: number;
  enemiesTotal: number;
  hostageLocated: boolean;
  escortsRescued: number;
  escortsTotal: number;
  hostageRescued: boolean;
  extractionReached: boolean;
  extractionCompleted: boolean;
}

/**
 * Reusable sequential, event-driven MissionObjectiveManager.
 * Enforces strict objective ordering for both Mission 1 (Hostage Rescue)
 * and Mission 2 (Military Extraction with multi-soldier rescue & defense).
 */
export class MissionObjectiveManager {
  private readonly definitions: readonly MissionObjectiveDefinition[];
  private readonly states: MissionObjectiveState[];
  private readonly locateBeforeEliminate: boolean;
  private activeIndex = 0;

  private readonly progress: ObjectiveProgressEvents = {
    infiltrated: false,
    enemiesNeutralized: 0,
    enemiesTotal: 3,
    hostageLocated: false,
    escortsRescued: 0,
    escortsTotal: 1,
    hostageRescued: false,
    extractionReached: false,
    extractionCompleted: false,
  };

  constructor(
    definitions: readonly MissionObjectiveDefinition[],
    totalEnemies: number,
    totalEscorts = 1,
    locateBeforeEliminate = false
  ) {
    this.definitions = definitions;
    this.locateBeforeEliminate = locateBeforeEliminate;
    this.progress.enemiesTotal = totalEnemies;
    this.progress.escortsTotal = Math.max(1, totalEscorts);
    this.states = definitions.map((def, idx) => ({
      id: def.id,
      stepNumber: def.stepNumber,
      title: def.title,
      description: def.description,
      completed: false,
      active: idx === 0,
      progressText: undefined,
    }));
    this.syncProgressLabels();
  }

  public reset(totalEnemies: number, totalEscorts = this.progress.escortsTotal): void {
    this.activeIndex = 0;
    this.progress.infiltrated = false;
    this.progress.enemiesNeutralized = 0;
    this.progress.enemiesTotal = totalEnemies;
    this.progress.hostageLocated = false;
    this.progress.escortsRescued = 0;
    this.progress.escortsTotal = Math.max(1, totalEscorts);
    this.progress.hostageRescued = false;
    this.progress.extractionReached = false;
    this.progress.extractionCompleted = false;

    for (let i = 0; i < this.states.length; i++) {
      this.states[i].completed = false;
      this.states[i].active = i === 0;
      this.states[i].progressText = undefined;
    }
    this.syncProgressLabels();
  }

  public getActiveObjectiveId(): MissionObjectiveId | null {
    return this.states[this.activeIndex]?.id ?? null;
  }

  public getActiveIndex(): number {
    return this.activeIndex;
  }

  public getObjectivesSnapshot(): MissionObjectiveState[] {
    return this.states.map((s) => ({ ...s }));
  }

  public isReadyForHostageRescue(): boolean {
    const activeId = this.getActiveObjectiveId();
    if (this.locateBeforeEliminate) {
      return activeId === MissionObjectiveId.RESCUE_HOSTAGE;
    }
    return (
      activeId === MissionObjectiveId.LOCATE_HOSTAGE ||
      activeId === MissionObjectiveId.RESCUE_HOSTAGE
    );
  }

  public isReadyForExtraction(): boolean {
    const activeId = this.getActiveObjectiveId();
    return (
      activeId === MissionObjectiveId.REACH_EXTRACTION ||
      activeId === MissionObjectiveId.DEFEND_EXTRACTION
    );
  }

  public isAllComplete(): boolean {
    return this.progress.extractionCompleted;
  }

  /**
   * Processes discrete mission facts and returns true if any objective state or
   * progress text changed (enabling strictly event-driven HUD updates).
   */
  public applyFacts(facts: Partial<ObjectiveProgressEvents>): boolean {
    let dirty = false;

    if (facts.infiltrated !== undefined && facts.infiltrated !== this.progress.infiltrated) {
      this.progress.infiltrated = facts.infiltrated;
      dirty = true;
    }
    if (
      facts.enemiesNeutralized !== undefined &&
      facts.enemiesNeutralized !== this.progress.enemiesNeutralized
    ) {
      this.progress.enemiesNeutralized = facts.enemiesNeutralized;
      dirty = true;
    }

    if (facts.hostageLocated !== undefined && facts.hostageLocated && !this.progress.hostageLocated) {
      const canLocate = this.locateBeforeEliminate
        ? this.progress.infiltrated
        : this.progress.infiltrated &&
          this.progress.enemiesNeutralized >= this.progress.enemiesTotal;
      if (canLocate) {
        this.progress.hostageLocated = true;
        dirty = true;
      }
    }

    if (
      facts.escortsRescued !== undefined &&
      facts.escortsRescued > this.progress.escortsRescued
    ) {
      const canRescue =
        this.progress.infiltrated &&
        this.progress.hostageLocated &&
        this.progress.enemiesNeutralized >= this.progress.enemiesTotal;
      if (canRescue) {
        this.progress.escortsRescued = Math.min(
          this.progress.escortsTotal,
          facts.escortsRescued
        );
        if (this.progress.escortsRescued >= this.progress.escortsTotal) {
          this.progress.hostageRescued = true;
        }
        dirty = true;
      }
    }

    if (facts.hostageRescued !== undefined && facts.hostageRescued && !this.progress.hostageRescued) {
      if (
        this.progress.infiltrated &&
        this.progress.enemiesNeutralized >= this.progress.enemiesTotal &&
        this.progress.hostageLocated
      ) {
        this.progress.escortsRescued = this.progress.escortsTotal;
        this.progress.hostageRescued = true;
        dirty = true;
      }
    }

    if (
      facts.extractionReached !== undefined &&
      facts.extractionReached &&
      !this.progress.extractionReached
    ) {
      if (this.progress.hostageRescued) {
        this.progress.extractionReached = true;
        dirty = true;
      }
    }

    if (
      facts.extractionCompleted !== undefined &&
      facts.extractionCompleted &&
      !this.progress.extractionCompleted
    ) {
      if (this.progress.hostageRescued) {
        this.progress.extractionReached = true;
        this.progress.extractionCompleted = true;
        dirty = true;
      }
    }

    if (!dirty) return false;

    // Advance sequentially, never allowing out-of-order completion
    while (this.activeIndex < this.states.length) {
      const current = this.states[this.activeIndex];
      const satisfied = this.isObjectiveSatisfied(current.id);
      if (!satisfied) break;

      current.completed = true;
      current.active = false;
      this.activeIndex++;
    }

    if (this.activeIndex < this.states.length) {
      this.states[this.activeIndex].active = true;
    }

    this.syncProgressLabels();
    return true;
  }

  private isObjectiveSatisfied(id: MissionObjectiveId): boolean {
    switch (id) {
      case MissionObjectiveId.INFILTRATE:
        return this.progress.infiltrated;
      case MissionObjectiveId.ELIMINATE_THREAT:
        return this.progress.enemiesNeutralized >= this.progress.enemiesTotal;
      case MissionObjectiveId.LOCATE_HOSTAGE:
        return this.progress.hostageLocated;
      case MissionObjectiveId.RESCUE_HOSTAGE:
        return this.progress.hostageRescued;
      case MissionObjectiveId.REACH_EXTRACTION:
        return this.progress.extractionReached || this.progress.extractionCompleted;
      case MissionObjectiveId.DEFEND_EXTRACTION:
        return this.progress.extractionCompleted;
      case MissionObjectiveId.OPERATION_COMPLETE:
        return this.progress.extractionCompleted;
      default:
        return false;
    }
  }

  private syncProgressLabels(): void {
    for (let i = 0; i < this.states.length; i++) {
      const item = this.states[i];
      if (item.id === MissionObjectiveId.ELIMINATE_THREAT) {
        item.progressText = `${this.progress.enemiesNeutralized}/${this.progress.enemiesTotal}`;
      } else if (item.id === MissionObjectiveId.RESCUE_HOSTAGE && this.progress.escortsTotal > 1) {
        item.progressText = `${this.progress.escortsRescued}/${this.progress.escortsTotal}`;
      } else if (item.completed) {
        item.progressText = 'Done';
      } else {
        item.progressText = undefined;
      }
    }
  }

  public getDefinitions(): readonly MissionObjectiveDefinition[] {
    return this.definitions;
  }
}
