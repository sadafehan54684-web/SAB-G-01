import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { EnemyAIManager } from '../npc/EnemyAIManager';
import { HostageNPCController } from '../npc/HostageNPCController';
import { PlayerController } from '../player/PlayerController';
import { ResourceManager } from '../ResourceManager';
import { GraphicsPresetConfig } from '../types';
import { ExtractionHelicopterController } from './ExtractionHelicopterController';
import {
  ExtractionTickResult,
  ExtractionZoneController,
} from './ExtractionZoneController';
import { MISSION_1_HOSTAGE_RESCUE } from './Mission1Config';
import { MissionObjectiveManager } from './MissionObjectiveManager';
import { MissionStateController } from './MissionStateController';
import {
  MissionConfig,
  MissionHudSnapshot,
  MissionLifecycleState,
  MissionObjectiveId,
  MissionResultSummary,
  ZoneBounds2D,
} from './types';

function isInsideZone2D(x: number, z: number, zone: ZoneBounds2D): boolean {
  return (
    x >= zone.minX &&
    x <= zone.maxX &&
    z >= zone.minZ &&
    z <= zone.maxZ
  );
}

/**
 * Reusable Phase 7/8 MissionManager coordinating Mission State, Event-Driven
 * Objectives, Multi-Escort Support, Timed Helicopter Extraction Defense,
 * Audio Cues, and Reset/Replay for Mission 1 & Mission 2.
 */
export class MissionManager {
  public readonly config: MissionConfig;
  public readonly stateController = new MissionStateController();
  public readonly objectiveManager: MissionObjectiveManager;
  public readonly extractionZone: ExtractionZoneController;

  private readonly player: PlayerController;
  private readonly enemyAiManager: EnemyAIManager;
  private readonly escorts: readonly HostageNPCController[];
  private readonly helicopter: ExtractionHelicopterController | null;
  private readonly audio: WeaponAudioSystem;
  private readonly hudListeners = new Set<(snapshot: MissionHudSnapshot) => void>();
  private readonly unsubEscortRescues: (() => void)[] = [];
  private readonly escortPositions: THREE.Vector3[] = [];

  private lastEnemiesAlive = -1;
  private lastRescuedCount = -1;
  private lastEmittedSecond = -1;
  private lastEmittedLifecycle: MissionLifecycleState = MissionLifecycleState.BRIEFING;
  private lastEmittedObjIndex = -1;
  private lastEmittedExtractionText = '';
  private lastEmittedExtractionBucket = -1;
  private lastEmittedUnlocked = false;
  private extractionDefenseAlerted = false;
  private lastResult: MissionResultSummary | null = null;

  private readonly extractionTick: ExtractionTickResult = {
    unlocked: false,
    playerInZone: false,
    hostageInZone: false,
    distanceMeters: 999,
    holdProgress: 0,
    confirmed: false,
    statusText: 'Standby',
  };

  private readonly hudSnapshot: MissionHudSnapshot;

  constructor(
    scene: THREE.Scene,
    resourceManager: ResourceManager,
    player: PlayerController,
    enemyAiManager: EnemyAIManager,
    escortOrList: HostageNPCController | readonly HostageNPCController[],
    audio: WeaponAudioSystem,
    preset: GraphicsPresetConfig,
    config: MissionConfig = MISSION_1_HOSTAGE_RESCUE
  ) {
    this.config = config;
    this.player = player;
    this.enemyAiManager = enemyAiManager;
    this.escorts = Array.isArray(escortOrList) ? escortOrList : [escortOrList];
    this.audio = audio;

    for (let i = 0; i < this.escorts.length; i++) {
      this.escortPositions.push(this.escorts[i].getPosition());
    }

    const rescueThreatCounts = enemyAiManager.getRescueThreatCounts();
    this.objectiveManager = new MissionObjectiveManager(
      config.objectives,
      rescueThreatCounts.total,
      this.escorts.length,
      Boolean(config.locateBeforeEliminate)
    );
    this.extractionZone = new ExtractionZoneController(
      scene,
      resourceManager,
      config.extractionZone,
      preset
    );
    this.helicopter = config.hasHelicopterExtraction
      ? new ExtractionHelicopterController(
          scene,
          resourceManager,
          config.extractionZone,
          preset
        )
      : null;

    const deploy = config.playerDeploy;
    this.player.setDeployPose(
      deploy.x,
      deploy.y,
      deploy.z,
      deploy.bodyYaw,
      deploy.camYaw,
      deploy.camPitch
    );

    this.hudSnapshot = {
      missionId: config.id,
      missionNumber: config.briefing.missionNumber,
      missionName: config.briefing.missionName,
      lifecycle: MissionLifecycleState.BRIEFING,
      elapsedSec: 0,
      activeObjectiveIndex: 0,
      objectives: this.objectiveManager.getObjectivesSnapshot(),
      enemiesNeutralized: 0,
      enemiesTotal: enemyAiManager.getTotalCount(),
      hostageRescued: false,
      escortRescuedCount: 0,
      escortTotalCount: this.escorts.length,
      extractionUnlocked: false,
      extractionProgress: 0,
      extractionDistanceMeters: 0,
      extractionStatusText: 'Standby',
      result: null,
    };

    // Subscribe once per escort unit
    for (let i = 0; i < this.escorts.length; i++) {
      const unsub = this.escorts[i].subscribeRescueCompleted(() => {
        if (!this.stateController.isCombatAndAiAllowed()) return;
        const rescuedCount = this.getEscortsRescuedCount();
        const changed = this.objectiveManager.applyFacts({
          hostageLocated: true,
          escortsRescued: rescuedCount,
          hostageRescued: rescuedCount >= this.escorts.length,
        });
        this.audio.playHostageRescuedCue();
        if (changed) {
          this.syncExtractionUnlock();
          this.emitHudSnapshot(true);
        }
      });
      this.unsubEscortRescues.push(unsub);
    }

    this.resetMissionEntitiesOnly();
  }

  private getEscortsRescuedCount(): number {
    let count = 0;
    for (let i = 0; i < this.escorts.length; i++) {
      if (this.escorts[i].isRescued()) count++;
    }
    return count;
  }

  public applyPreset(preset: GraphicsPresetConfig): void {
    this.extractionZone.applyPreset(preset);
    this.helicopter?.applyPreset(preset);
  }

  public startMission(): void {
    this.resetMissionEntitiesOnly();
    this.stateController.startMission();
    this.audio.playMissionBriefingCue();
    this.emitHudSnapshot(true);
  }

  public restartMission(): void {
    this.startMission();
  }

  public returnToBriefing(): void {
    this.resetMissionEntitiesOnly();
    this.stateController.resetToBriefing();
    this.emitHudSnapshot(true);
  }

  public pause(): void {
    const prev = this.stateController.getState();
    this.stateController.pause();
    if (this.stateController.getState() !== prev) {
      this.emitHudSnapshot(true);
    }
  }

  public resume(): void {
    const prev = this.stateController.getState();
    this.stateController.resume();
    if (this.stateController.getState() !== prev) {
      this.emitHudSnapshot(true);
    }
  }

  public isGameplayActive(): boolean {
    return this.stateController.isCombatAndAiAllowed();
  }

  public subscribeHud(listener: (snapshot: MissionHudSnapshot) => void): () => void {
    this.hudListeners.add(listener);
    this.buildSnapshotData();
    listener(this.hudSnapshot);
    return () => {
      this.hudListeners.delete(listener);
    };
  }

  private resetMissionEntitiesOnly(): void {
    const deploy = this.config.playerDeploy;
    this.player.setDeployPose(
      deploy.x,
      deploy.y,
      deploy.z,
      deploy.bodyYaw,
      deploy.camYaw,
      deploy.camPitch
    );
    this.player.resetSpawn();
    this.enemyAiManager.resetAll();

    for (let i = 0; i < this.escorts.length; i++) {
      this.escorts[i].reset();
      this.escorts[i].setRescueUnlocked(false);
    }

    const rescueThreatCounts = this.enemyAiManager.getRescueThreatCounts();
    this.objectiveManager.reset(rescueThreatCounts.total, this.escorts.length);
    this.extractionZone.reset();
    this.helicopter?.reset();

    this.lastEnemiesAlive = this.enemyAiManager.getTotalCount();
    this.lastRescuedCount = 0;
    this.lastEmittedSecond = -1;
    this.lastEmittedObjIndex = -1;
    this.lastEmittedExtractionText = '';
    this.lastEmittedExtractionBucket = -1;
    this.lastEmittedUnlocked = false;
    this.extractionDefenseAlerted = false;
    this.lastResult = null;
  }

  public update(dt: number): void {
    if (!this.stateController.isCombatAndAiAllowed()) {
      return;
    }

    this.stateController.advanceTimer(dt);

    // 1. Check Failure Condition: Player HP <= 0
    if (!this.player.isAlive()) {
      this.failMission(
        this.config.hasHelicopterExtraction
          ? 'Operator incapacitated during extraction mission.'
          : 'Operator incapacitated in combat.'
      );
      return;
    }

    const playerPos = this.player.getPosition();
    const aliveEnemies = this.enemyAiManager.getAliveCount();
    const rescueThreats = this.enemyAiManager.getRescueThreatCounts();

    let objChanged = false;
    const prevObjId = this.objectiveManager.getActiveObjectiveId();

    // 2. Objective 1 — DEPLOY / INFILTRATE
    if (isInsideZone2D(playerPos.x, playerPos.z, this.config.infiltrationZone)) {
      if (this.objectiveManager.applyFacts({ infiltrated: true })) {
        objChanged = true;
      }
    }

    // 3. Threat elimination tracking (event-driven on enemy count change)
    if (aliveEnemies !== this.lastEnemiesAlive) {
      this.lastEnemiesAlive = aliveEnemies;
      if (
        this.objectiveManager.applyFacts({
          enemiesNeutralized: rescueThreats.neutralized,
        })
      ) {
        objChanged = true;
      }
    }

    // 4. Locate Hostage / Stranded Soldiers (holding wing entry or close proximity)
    const activeAfterCombat = this.objectiveManager.getActiveObjectiveId();
    if (activeAfterCombat === MissionObjectiveId.LOCATE_HOSTAGE) {
      const inRoom = isInsideZone2D(
        playerPos.x,
        playerPos.z,
        this.config.hostageRoomZone
      );
      let nearAnyEscort = false;
      const locateRange = this.escorts.length > 1 ? 5.6 : 4.4;
      for (let i = 0; i < this.escorts.length; i++) {
        if (this.escorts[i].getDistanceToPlayer() <= locateRange) {
          nearAnyEscort = true;
          break;
        }
      }
      if (inRoom || nearAnyEscort) {
        if (this.objectiveManager.applyFacts({ hostageLocated: true })) {
          objChanged = true;
        }
      }
    }

    // Sync rescue unlock across all escort units
    const rescueReady = this.objectiveManager.isReadyForHostageRescue();
    for (let i = 0; i < this.escorts.length; i++) {
      this.escorts[i].setRescueUnlocked(rescueReady);
    }

    const nextObjId = this.objectiveManager.getActiveObjectiveId();
    if (
      objChanged &&
      nextObjId !== prevObjId &&
      nextObjId !== MissionObjectiveId.REACH_EXTRACTION &&
      nextObjId !== MissionObjectiveId.DEFEND_EXTRACTION &&
      nextObjId !== MissionObjectiveId.OPERATION_COMPLETE
    ) {
      this.audio.playObjectiveUpdateCue();
    }

    // 5. Extraction Zone Escort & Timed Helicopter Defense
    const extractionUnlocked = this.objectiveManager.isReadyForExtraction();
    this.syncExtractionUnlock();

    const rescuedCount = this.getEscortsRescuedCount();
    const allRescued = rescuedCount >= this.escorts.length;
    const isSoldierSquad = this.escorts.length > 1 || this.escorts[0]?.config.role === 'soldier';

    const ex = this.extractionZone.updateSquad(
      dt,
      playerPos,
      this.escortPositions,
      allRescued,
      isSoldierSquad,
      this.extractionTick
    );

    const defenseActive =
      extractionUnlocked && ex.playerInZone && ex.hostageInZone && !ex.confirmed;

    if (
      extractionUnlocked &&
      this.config.extractionZone.isDefenseSequence &&
      ex.playerInZone &&
      ex.hostageInZone &&
      !this.extractionDefenseAlerted
    ) {
      this.extractionDefenseAlerted = true;
      if (this.objectiveManager.applyFacts({ extractionReached: true })) {
        objChanged = true;
      }
      this.audio.playObjectiveUpdateCue();
      // Mobilize surviving extraction-perimeter hostiles toward the LZ
      this.enemyAiManager.alertAllToPosition(
        this.config.extractionZone.x,
        this.config.extractionZone.y,
        this.config.extractionZone.z - 1.5
      );
    }

    this.helicopter?.update(
      dt,
      extractionUnlocked,
      defenseActive,
      ex.holdProgress,
      ex.confirmed
    );

    if (extractionUnlocked && ex.confirmed) {
      this.completeMission();
      return;
    }

    // Emit HUD updates ONLY when meaningful discrete data changes (zero React spam)
    const wholeSecond = Math.floor(this.stateController.getElapsedSec());
    const progressBucket = Math.round(ex.holdProgress * 20);
    const activeIdx = this.objectiveManager.getActiveIndex();

    if (
      objChanged ||
      rescuedCount !== this.lastRescuedCount ||
      wholeSecond !== this.lastEmittedSecond ||
      activeIdx !== this.lastEmittedObjIndex ||
      ex.statusText !== this.lastEmittedExtractionText ||
      progressBucket !== this.lastEmittedExtractionBucket ||
      ex.unlocked !== this.lastEmittedUnlocked ||
      this.stateController.getState() !== this.lastEmittedLifecycle
    ) {
      this.lastRescuedCount = rescuedCount;
      this.emitHudSnapshot(false);
    }
  }

  public failMission(reason: string): void {
    if (!this.stateController.fail(reason)) return;
    this.audio.playMissionFailedCue();
    const rescuedCount = this.getEscortsRescuedCount();
    this.lastResult = {
      outcome: 'FAILED',
      missionNumber: this.config.briefing.missionNumber,
      missionName: this.config.briefing.missionName,
      successSummary: this.config.briefing.successSummary ?? '',
      failureReason: reason,
      elapsedSec: this.stateController.getElapsedSec(),
      enemiesNeutralized: Math.max(
        0,
        this.enemyAiManager.getTotalCount() - this.enemyAiManager.getAliveCount()
      ),
      enemiesTotal: this.enemyAiManager.getTotalCount(),
      hostageRescued: rescuedCount >= this.escorts.length,
      escortRescuedCount: rescuedCount,
      escortTotalCount: this.escorts.length,
      objectives: this.objectiveManager.getObjectivesSnapshot(),
    };
    this.emitHudSnapshot(true);
  }

  private completeMission(): void {
    this.objectiveManager.applyFacts({ extractionCompleted: true });
    for (let i = 0; i < this.escorts.length; i++) {
      this.escorts[i].markExtractedSafe();
    }
    if (!this.stateController.complete()) return;

    this.audio.playExtractionConfirmedCue();
    this.audio.playMissionSuccessCue();

    this.lastResult = {
      outcome: 'COMPLETED',
      missionNumber: this.config.briefing.missionNumber,
      missionName: this.config.briefing.missionName,
      successSummary:
        this.config.briefing.successSummary ??
        'All mission objectives and extraction confirmed.',
      failureReason: null,
      elapsedSec: this.stateController.getElapsedSec(),
      enemiesNeutralized: Math.max(
        0,
        this.enemyAiManager.getTotalCount() - this.enemyAiManager.getAliveCount()
      ),
      enemiesTotal: this.enemyAiManager.getTotalCount(),
      hostageRescued: true,
      escortRescuedCount: this.escorts.length,
      escortTotalCount: this.escorts.length,
      objectives: this.objectiveManager.getObjectivesSnapshot(),
    };
    this.emitHudSnapshot(true);
  }

  private syncExtractionUnlock(): void {
    this.extractionZone.setUnlocked(this.objectiveManager.isReadyForExtraction());
  }

  private buildSnapshotData(): void {
    const lifecycle = this.stateController.getState();
    const elapsedSec = this.stateController.getElapsedSec();
    const total = this.enemyAiManager.getTotalCount();
    const neutralized = Math.max(0, total - this.enemyAiManager.getAliveCount());
    const rescuedCount = this.getEscortsRescuedCount();

    this.hudSnapshot.missionId = this.config.id;
    this.hudSnapshot.missionNumber = this.config.briefing.missionNumber;
    this.hudSnapshot.missionName = this.config.briefing.missionName;
    this.hudSnapshot.lifecycle = lifecycle;
    this.hudSnapshot.elapsedSec = elapsedSec;
    this.hudSnapshot.activeObjectiveIndex = this.objectiveManager.getActiveIndex();
    this.hudSnapshot.objectives = this.objectiveManager.getObjectivesSnapshot();
    this.hudSnapshot.enemiesNeutralized = neutralized;
    this.hudSnapshot.enemiesTotal = total;
    this.hudSnapshot.hostageRescued = rescuedCount >= this.escorts.length;
    this.hudSnapshot.escortRescuedCount = rescuedCount;
    this.hudSnapshot.escortTotalCount = this.escorts.length;
    this.hudSnapshot.extractionUnlocked = this.extractionZone
      ? this.objectiveManager.isReadyForExtraction()
      : false;
    this.hudSnapshot.extractionProgress = this.extractionTick.holdProgress;
    this.hudSnapshot.extractionDistanceMeters = this.extractionTick.distanceMeters;
    this.hudSnapshot.extractionStatusText = this.extractionTick.statusText;
    this.hudSnapshot.result = this.lastResult;
  }

  private emitHudSnapshot(force: boolean): void {
    if (this.hudListeners.size === 0 && !force) return;
    this.buildSnapshotData();

    this.lastEmittedSecond = Math.floor(this.hudSnapshot.elapsedSec);
    this.lastEmittedLifecycle = this.hudSnapshot.lifecycle;
    this.lastEmittedObjIndex = this.hudSnapshot.activeObjectiveIndex;
    this.lastEmittedExtractionText = this.hudSnapshot.extractionStatusText;
    this.lastEmittedExtractionBucket = Math.round(
      this.hudSnapshot.extractionProgress * 20
    );
    this.lastEmittedUnlocked = this.hudSnapshot.extractionUnlocked;

    const payload: MissionHudSnapshot = { ...this.hudSnapshot };
    this.hudListeners.forEach((cb) => cb(payload));
  }

  public dispose(scene: THREE.Scene): void {
    for (let i = 0; i < this.unsubEscortRescues.length; i++) {
      this.unsubEscortRescues[i]();
    }
    this.unsubEscortRescues.length = 0;
    this.hudListeners.clear();
    this.extractionZone.dispose(scene);
    this.helicopter?.dispose(scene);
  }
}
