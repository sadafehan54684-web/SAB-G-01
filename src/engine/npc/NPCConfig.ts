import { GraphicsPreset } from '../types';
import {
  CoverPoint,
  EnemySpawnConfig,
  HostageSpawnConfig,
  NPCPresetTuning,
} from './types';

export const MAX_ACTIVE_ENEMIES = 4;

export const NPC_PRESET_TUNING: Record<GraphicsPreset, NPCPresetTuning> = {
  [GraphicsPreset.LOW]: {
    preset: GraphicsPreset.LOW,
    aiDecisionIntervalSec: 0.22,
    hostageThinkIntervalSec: 0.2,
    fullDetailAiRangeMeters: 28,
    castShadows: false,
    enableEnemyMuzzleFlash: false,
    showDetailAccents: false,
  },
  [GraphicsPreset.MEDIUM]: {
    preset: GraphicsPreset.MEDIUM,
    aiDecisionIntervalSec: 0.12,
    hostageThinkIntervalSec: 0.12,
    fullDetailAiRangeMeters: 36,
    castShadows: false,
    enableEnemyMuzzleFlash: true,
    showDetailAccents: true,
  },
  [GraphicsPreset.HIGH]: {
    preset: GraphicsPreset.HIGH,
    aiDecisionIntervalSec: 0.06,
    hostageThinkIntervalSec: 0.08,
    fullDetailAiRangeMeters: 48,
    castShadows: true,
    enableEnemyMuzzleFlash: true,
    showDetailAccents: true,
  },
};

/**
 * Lightweight precomputed cover points aligned to existing LOW-tier Jersey barriers,
 * courtyard crates, and interior doorway jambs so cover behavior works identically
 * across LOW, MEDIUM, and HIGH presets without navmesh overhead.
 */
export const COMPOUND_COVER_TEMPLATES: readonly Omit<CoverPoint, 'occupiedById'>[] = [
  // Behind East Jersey Barrier [6.5, 11.2]
  {
    id: 'cov_east_barrier_n',
    x: 6.5,
    y: 0.04,
    z: 10.25,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'cov_east_barrier_s',
    x: 6.5,
    y: 0.04,
    z: 12.15,
    shieldDirX: 0,
    shieldDirZ: -1,
  },
  // Behind West Jersey Barrier [-6.5, 11.2]
  {
    id: 'cov_west_barrier_n',
    x: -6.5,
    y: 0.04,
    z: 10.25,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'cov_west_barrier_s',
    x: -6.5,
    y: 0.04,
    z: 12.15,
    shieldDirX: 0,
    shieldDirZ: -1,
  },
  // Behind Forward Courtyard Barriers [-9.5, 6.0] & [9.5, 6.0]
  {
    id: 'cov_fwd_east',
    x: 9.85,
    y: 0.04,
    z: 5.05,
    shieldDirX: -0.38,
    shieldDirZ: 0.92,
  },
  {
    id: 'cov_fwd_west',
    x: -9.85,
    y: 0.04,
    z: 5.05,
    shieldDirX: 0.38,
    shieldDirZ: 0.92,
  },
  // Near East Crate Stack [10.8, 12.0]
  {
    id: 'cov_east_crates',
    x: 11.9,
    y: 0.04,
    z: 11.9,
    shieldDirX: -1,
    shieldDirZ: 0,
  },
  // Near West Crate Stack [-10.8, 12.2]
  {
    id: 'cov_west_crates',
    x: -11.9,
    y: 0.04,
    z: 12.1,
    shieldDirX: 1,
    shieldDirZ: 0,
  },
  // Building Interior Corridor East Wing Door Jamb Cover
  {
    id: 'cov_interior_se_door',
    x: 2.75,
    y: 0.19,
    z: -1.15,
    shieldDirX: -1,
    shieldDirZ: 0,
  },
  {
    id: 'cov_interior_corridor_n',
    x: -0.75,
    y: 0.19,
    z: -5.2,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  // North-West Holding Room (Briefing Table & Door Jamb)
  {
    id: 'cov_interior_nw_table_n',
    x: -5.5,
    y: 0.19,
    z: -8.85,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'cov_interior_nw_table_s',
    x: -5.5,
    y: 0.19,
    z: -6.95,
    shieldDirX: 0,
    shieldDirZ: -1,
  },
  {
    id: 'cov_interior_nw_door',
    x: -2.55,
    y: 0.19,
    z: -6.55,
    shieldDirX: 0.85,
    shieldDirZ: -0.52,
  },
];

/**
 * Cover points aligned to the Abandoned Factory damaged vehicles, rusted yard crates,
 * interior columns, and East Wing partition wall.
 */
export const FACTORY_COVER_TEMPLATES: readonly Omit<CoverPoint, 'occupiedById'>[] = [
  // Damaged Van near factory entrance (-5.4, 9.2)
  {
    id: 'fac_cov_van_n',
    x: -5.4,
    y: 0.04,
    z: 6.4,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'fac_cov_van_s',
    x: -5.4,
    y: 0.04,
    z: 12.1,
    shieldDirX: 0,
    shieldDirZ: -1,
  },
  // Damaged Cargo Truck in yard (8.8, 16.5)
  {
    id: 'fac_cov_truck_n',
    x: 8.6,
    y: 0.04,
    z: 13.3,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'fac_cov_truck_w',
    x: 5.5,
    y: 0.04,
    z: 16.6,
    shieldDirX: 1,
    shieldDirZ: 0,
  },
  // Rusted yard crates
  {
    id: 'fac_cov_crate_center',
    x: 2.6,
    y: 0.04,
    z: 11.4,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'fac_cov_crate_west',
    x: -11.4,
    y: 0.04,
    z: 13.9,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  // Factory interior columns & partition wall
  {
    id: 'fac_cov_col_sw',
    x: -3.2,
    y: 0.16,
    z: -2.4,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'fac_cov_col_se',
    x: 3.2,
    y: 0.16,
    z: -2.4,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'fac_cov_partition_n',
    x: 5.8,
    y: 0.16,
    z: -6.4,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
  {
    id: 'fac_cov_crate_hall',
    x: 1.2,
    y: 0.16,
    z: -10.5,
    shieldDirX: 0,
    shieldDirZ: 1,
  },
];

/**
 * 3 tactical Enemy AI units placed across distinct tactical zones of the compound
 * (courtyard flanks + building interior) to exercise patrol, LOS, cover, and combat
 * while staying within the 3-4 active enemy budget for 2GB RAM Android devices.
 */
export const DEFAULT_ENEMY_SPAWNS: readonly EnemySpawnConfig[] = [
  {
    id: 'enemy_courtyard_east',
    callsign: 'Hostile-1',
    spawnX: 7.4,
    spawnY: 0,
    spawnZ: 8.6,
    spawnYaw: -0.35,
    maxHealth: 95,
    patrolSpeed: 1.75,
    chaseSpeed: 3.7,
    detectionRange: 25,
    fovHalfAngleRad: 1.02, // ~58 deg half-angle (~116 deg cone)
    waypoints: [
      { x: 7.4, y: 0, z: 8.6, pauseSec: 1.4 },
      { x: 9.8, y: 0, z: 5.2, pauseSec: 1.1 },
      { x: 5.2, y: 0, z: 5.4, pauseSec: 1.2 },
    ],
    combat: {
      damagePerShot: 9,
      reactionDelaySec: 0.42,
      fireIntervalSec: 0.24,
      burstCount: 3,
      burstCooldownSec: 1.15,
      accuracySpreadRad: 0.055,
      effectiveRangeMeters: 30,
      preferredAttackDist: 10.5,
    },
  },
  {
    id: 'enemy_courtyard_west',
    callsign: 'Hostile-2',
    spawnX: -7.8,
    spawnY: 0,
    spawnZ: 7.2,
    spawnYaw: 0.35,
    maxHealth: 95,
    patrolSpeed: 1.7,
    chaseSpeed: 3.65,
    detectionRange: 24,
    fovHalfAngleRad: 1.0,
    waypoints: [
      { x: -7.8, y: 0, z: 7.2, pauseSec: 1.5 },
      { x: -5.8, y: 0, z: 9.8, pauseSec: 1.0 },
      { x: -9.6, y: 0, z: 4.8, pauseSec: 1.4 },
    ],
    combat: {
      damagePerShot: 9,
      reactionDelaySec: 0.46,
      fireIntervalSec: 0.26,
      burstCount: 3,
      burstCooldownSec: 1.25,
      accuracySpreadRad: 0.06,
      effectiveRangeMeters: 28,
      preferredAttackDist: 10.0,
    },
  },
  {
    id: 'enemy_building_interior',
    callsign: 'Hostile-3',
    spawnX: 3.6,
    spawnY: 0.19,
    spawnZ: -2.2,
    spawnYaw: -Math.PI * 0.5,
    maxHealth: 100,
    patrolSpeed: 1.55,
    chaseSpeed: 3.4,
    detectionRange: 20,
    fovHalfAngleRad: 1.05,
    waypoints: [
      { x: 4.6, y: 0.19, z: -2.1, pauseSec: 1.6 },
      { x: 0.0, y: 0.19, z: -2.1, pauseSec: 1.4 },
      { x: 0.0, y: 0.19, z: -6.4, pauseSec: 1.2 },
      { x: 0.0, y: 0.19, z: -2.1, pauseSec: 1.0 },
    ],
    combat: {
      damagePerShot: 10,
      reactionDelaySec: 0.38,
      fireIntervalSec: 0.25,
      burstCount: 3,
      burstCooldownSec: 1.1,
      accuracySpreadRad: 0.05,
      effectiveRangeMeters: 24,
      preferredAttackDist: 7.5,
    },
  },
];

/**
 * Civilian Hostage NPC positioned inside the secure North-West building room.
 * Leaves room entrance clear (door at x: -1.80, z: -8.74..-7.14) and provides
 * reusable rescue hooks for Phase 7.
 */
export const DEFAULT_HOSTAGE_SPAWN: HostageSpawnConfig = {
  id: 'hostage_civilian_1',
  name: 'Civilian Hostage',
  spawnX: -5.8,
  spawnY: 0.19,
  spawnZ: -8.9,
  spawnYaw: 0.45,
  walkSpeed: 2.35,
  followRunSpeed: 4.15,
  interactRangeMeters: 2.65,
  followMinDistMeters: 1.85,
  followMaxDistMeters: 16.0,
};
