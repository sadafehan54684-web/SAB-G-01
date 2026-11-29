import { EnemySpawnConfig, HostageSpawnConfig } from '../npc/types';

export enum MissionLifecycleState {
  BRIEFING = 'BRIEFING',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum MissionObjectiveId {
  INFILTRATE = 'INFILTRATE',
  ELIMINATE_THREAT = 'ELIMINATE_THREAT',
  LOCATE_HOSTAGE = 'LOCATE_HOSTAGE',
  RESCUE_HOSTAGE = 'RESCUE_HOSTAGE',
  REACH_EXTRACTION = 'REACH_EXTRACTION',
  DEFEND_EXTRACTION = 'DEFEND_EXTRACTION',
  OPERATION_COMPLETE = 'OPERATION_COMPLETE',
}

export interface MissionObjectiveDefinition {
  id: MissionObjectiveId;
  stepNumber: number;
  title: string;
  description: string;
}

export interface MissionObjectiveState {
  id: MissionObjectiveId;
  stepNumber: number;
  title: string;
  description: string;
  completed: boolean;
  active: boolean;
  progressText?: string;
}

export interface ZoneBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ExtractionPointConfig {
  x: number;
  y: number;
  z: number;
  radiusMeters: number;
  hostageMaxRadiusMeters: number;
  holdDurationSec: number;
  label: string;
  isDefenseSequence?: boolean;
}

export interface PlayerDeployConfig {
  x: number;
  y: number;
  z: number;
  bodyYaw: number;
  camYaw: number;
  camPitch: number;
}

export interface MissionBriefingMeta {
  missionNumber: number;
  codeName: string;
  missionName: string;
  operationType: string;
  threatLevel: string;
  initialHostageStatus: string;
  enemyIntelSummary: string;
  primaryObjectiveSummary: string;
  extractionObjectiveSummary: string;
  insertionSummary?: string;
  successSummary?: string;
}

export type MissionEnvironmentId = 'compound' | 'abandoned_factory';

export interface MissionConfig {
  id: string;
  environmentId: MissionEnvironmentId;
  briefing: MissionBriefingMeta;
  playerDeploy: PlayerDeployConfig;
  infiltrationZone: ZoneBounds2D;
  hostageRoomZone: ZoneBounds2D;
  extractionZone: ExtractionPointConfig;
  enemies: readonly EnemySpawnConfig[];
  hostage: HostageSpawnConfig;
  escorts?: readonly HostageSpawnConfig[];
  locateBeforeEliminate?: boolean;
  hasHelicopterExtraction?: boolean;
  objectives: readonly MissionObjectiveDefinition[];
}

export interface MissionResultSummary {
  outcome: 'COMPLETED' | 'FAILED';
  missionNumber: number;
  missionName: string;
  successSummary: string;
  failureReason: string | null;
  elapsedSec: number;
  enemiesNeutralized: number;
  enemiesTotal: number;
  hostageRescued: boolean;
  escortRescuedCount: number;
  escortTotalCount: number;
  objectives: MissionObjectiveState[];
}

export interface MissionHudSnapshot {
  missionId: string;
  missionNumber: number;
  missionName: string;
  lifecycle: MissionLifecycleState;
  elapsedSec: number;
  activeObjectiveIndex: number;
  objectives: MissionObjectiveState[];
  enemiesNeutralized: number;
  enemiesTotal: number;
  hostageRescued: boolean;
  escortRescuedCount: number;
  escortTotalCount: number;
  extractionUnlocked: boolean;
  extractionProgress: number;
  extractionDistanceMeters: number;
  extractionStatusText: string;
  result: MissionResultSummary | null;
}
