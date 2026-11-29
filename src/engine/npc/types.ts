import * as THREE from 'three';
import { PlayerJointRig } from '../player/types';
import { GraphicsPreset } from '../types';

export enum EnemyAIState {
  IDLE = 'IDLE',
  PATROL = 'PATROL',
  ALERT = 'ALERT',
  INVESTIGATE = 'INVESTIGATE',
  CHASE = 'CHASE',
  ATTACK = 'ATTACK',
  TAKE_COVER = 'TAKE_COVER',
  RETURN_TO_PATROL = 'RETURN_TO_PATROL',
  DEAD = 'DEAD',
}

export enum HostageState {
  IDLE = 'IDLE',
  SCARED = 'SCARED',
  FOLLOW_PLAYER = 'FOLLOW_PLAYER',
  STOP = 'STOP',
  RESCUED = 'RESCUED',
}

export enum NPCAnimClip {
  IDLE = 'idle',
  SCARED_IDLE = 'scaredIdle',
  WALK = 'walk',
  RUN = 'run',
  FOLLOW = 'follow',
  STOP = 'stop',
  AIM = 'aim',
  FIRE = 'fire',
  HIT = 'hit',
  DEATH = 'death',
  RESCUE = 'rescue',
}

export interface Waypoint {
  x: number;
  y: number;
  z: number;
  pauseSec?: number;
}

export interface CoverPoint {
  id: string;
  x: number;
  y: number;
  z: number;
  /** World-space normal pointing from behind cover toward the threat side */
  shieldDirX: number;
  shieldDirZ: number;
  occupiedById: string | null;
}

export interface EnemyCombatProfile {
  damagePerShot: number;
  reactionDelaySec: number;
  fireIntervalSec: number;
  burstCount: number;
  burstCooldownSec: number;
  accuracySpreadRad: number;
  effectiveRangeMeters: number;
  preferredAttackDist: number;
}

export type EscortRole = 'civilian' | 'soldier';

export interface EnemySpawnConfig {
  id: string;
  callsign: string;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  maxHealth: number;
  patrolSpeed: number;
  chaseSpeed: number;
  detectionRange: number;
  fovHalfAngleRad: number;
  waypoints: Waypoint[];
  combat: EnemyCombatProfile;
  /** True if this enemy guards the rescue sector and must be eliminated to unlock rescue */
  isRescueThreat?: boolean;
  /** True if this enemy defends the extraction perimeter */
  isExtractionThreat?: boolean;
}

export interface HostageSpawnConfig {
  id: string;
  name: string;
  role?: EscortRole;
  spawnX: number;
  spawnY: number;
  spawnZ: number;
  spawnYaw: number;
  walkSpeed: number;
  followRunSpeed: number;
  interactRangeMeters: number;
  followMinDistMeters: number;
  followMaxDistMeters: number;
}

export interface NPCPresetTuning {
  preset: GraphicsPreset;
  /** Interval between full AI state/LOS evaluations per enemy (seconds) */
  aiDecisionIntervalSec: number;
  /** Interval for hostage follow/LOS checks (seconds) */
  hostageThinkIntervalSec: number;
  /** Max distance at which AI runs full rate before dropping to slow background tick */
  fullDetailAiRangeMeters: number;
  /** Enable dynamic shadows on NPC meshes */
  castShadows: boolean;
  /** Enable subtle muzzle flash pulse on enemy rifle */
  enableEnemyMuzzleFlash: boolean;
  /** Show secondary gear pouches/detail meshes on NPCs */
  showDetailAccents: boolean;
}

export interface EnemySoldierRig extends PlayerJointRig {
  muzzleAnchor: THREE.Object3D;
  muzzleFlashMesh: THREE.Mesh;
  weaponGroup: THREE.Group;
}

export interface HostageNpcRig extends PlayerJointRig {
  isCivilian: boolean;
  role: EscortRole;
}

export interface DetectionResult {
  canSeeTarget: boolean;
  distanceSq: number;
  distance: number;
  inFov: boolean;
  hasLineOfSight: boolean;
}

export type HostageRescueReason = 'extraction' | 'manual' | 'scripted';

export interface HostageRescueEvent {
  hostageId: string;
  reason: HostageRescueReason;
  positionX: number;
  positionY: number;
  positionZ: number;
}

export type HostageRescueCallback = (event: HostageRescueEvent) => void;

export interface NpcHudSnapshot {
  playerHp: number;
  playerMaxHp: number;
  playerHurtAlpha: number;
  playerDowned: boolean;
  enemiesAlive: number;
  enemiesTotal: number;
  hostageState: HostageState;
  hostagePromptVisible: boolean;
  hostagePromptAction: string;
  hostageDistanceMeters: number;
}
