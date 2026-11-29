import * as THREE from 'three';
import { CoverPoint, EnemyAIState, EnemySpawnConfig } from './types';

export interface EnemyBlackboard {
  state: EnemyAIState;
  stateElapsed: number;
  waypointIndex: number;
  waypointPauseTimer: number;
  isWaitingAtWaypoint: boolean;
  alertTimer: number;
  investigateTimer: number;
  lostSightTimer: number;
  coverHoldTimer: number;
  coverCooldownTimer: number;
  takeDamageAlertTimer: number;
  lastKnownX: number;
  lastKnownY: number;
  lastKnownZ: number;
  hasLastKnown: boolean;
  activeCover: CoverPoint | null;
}

export function createInitialBlackboard(config: EnemySpawnConfig): EnemyBlackboard {
  return {
    state: config.waypoints.length > 0 ? EnemyAIState.PATROL : EnemyAIState.IDLE,
    stateElapsed: 0,
    waypointIndex: 0,
    waypointPauseTimer: 0,
    isWaitingAtWaypoint: false,
    alertTimer: 0,
    investigateTimer: 0,
    lostSightTimer: 0,
    coverHoldTimer: 0,
    coverCooldownTimer: 0,
    takeDamageAlertTimer: 0,
    lastKnownX: config.spawnX,
    lastKnownY: config.spawnY,
    lastKnownZ: config.spawnZ,
    hasLastKnown: false,
    activeCover: null,
  };
}

/**
 * Evaluates clean transitions across all 9 required EnemyAIState values:
 * IDLE, PATROL, ALERT, INVESTIGATE, CHASE, ATTACK, TAKE_COVER,
 * RETURN_TO_PATROL, and DEAD.
 */
export function evaluateEnemyStateTransitions(
  bb: EnemyBlackboard,
  config: EnemySpawnConfig,
  enemyPos: THREE.Vector3,
  playerAlive: boolean,
  canSeePlayer: boolean,
  distToPlayer: number,
  healthRatio: number,
  isLowPreset: boolean,
  tryAcquireCover: () => CoverPoint | null,
  releaseCover: () => void,
  onCombatSpotted: () => void
): void {
  if (bb.state === EnemyAIState.DEAD) {
    return;
  }

  const transitionTo = (next: EnemyAIState): void => {
    if (bb.state === next) return;
    if (bb.state === EnemyAIState.TAKE_COVER && next !== EnemyAIState.TAKE_COVER) {
      releaseCover();
    }
    bb.state = next;
    bb.stateElapsed = 0;
    bb.isWaitingAtWaypoint = false;
  };

  if (!playerAlive) {
    bb.hasLastKnown = false;
    if (
      bb.state !== EnemyAIState.IDLE &&
      bb.state !== EnemyAIState.PATROL &&
      bb.state !== EnemyAIState.RETURN_TO_PATROL
    ) {
      transitionTo(
        config.waypoints.length > 0 ? EnemyAIState.RETURN_TO_PATROL : EnemyAIState.IDLE
      );
    }
    return;
  }

  // If damaged by unseen player, immediately spin toward threat & alert
  if (bb.takeDamageAlertTimer > 0 && !canSeePlayer) {
    if (
      bb.state === EnemyAIState.IDLE ||
      bb.state === EnemyAIState.PATROL ||
      bb.state === EnemyAIState.RETURN_TO_PATROL
    ) {
      transitionTo(EnemyAIState.ALERT);
      bb.alertTimer = 0.45;
      onCombatSpotted();
      return;
    }
  }

  switch (bb.state) {
    case EnemyAIState.IDLE:
    case EnemyAIState.PATROL: {
      if (canSeePlayer) {
        bb.alertTimer = 0.28;
        transitionTo(EnemyAIState.ALERT);
        onCombatSpotted();
      } else if (bb.state === EnemyAIState.IDLE && config.waypoints.length > 0 && bb.stateElapsed > 1.5) {
        transitionTo(EnemyAIState.PATROL);
      }
      break;
    }

    case EnemyAIState.ALERT: {
      if (canSeePlayer) {
        if (bb.alertTimer <= 0) {
          if (distToPlayer <= config.combat.effectiveRangeMeters * 0.92) {
            transitionTo(EnemyAIState.ATTACK);
          } else {
            transitionTo(EnemyAIState.CHASE);
          }
        }
      } else if (bb.alertTimer <= 0) {
        if (bb.hasLastKnown) {
          bb.investigateTimer = 4.8;
          transitionTo(EnemyAIState.INVESTIGATE);
        } else {
          transitionTo(EnemyAIState.RETURN_TO_PATROL);
        }
      }
      break;
    }

    case EnemyAIState.ATTACK: {
      if (!canSeePlayer) {
        if (bb.lostSightTimer > 1.2) {
          transitionTo(EnemyAIState.CHASE);
        }
        break;
      }

      // Take cover under heavy damage or periodic tactical reposition (even on LOW, lightweight check)
      if (
        bb.coverCooldownTimer <= 0 &&
        (healthRatio < 0.65 || (!isLowPreset && bb.stateElapsed > 4.2))
      ) {
        const cov = tryAcquireCover();
        if (cov) {
          bb.coverHoldTimer = 2.6;
          bb.coverCooldownTimer = 7.5;
          transitionTo(EnemyAIState.TAKE_COVER);
          break;
        }
      }

      if (distToPlayer > config.combat.effectiveRangeMeters) {
        transitionTo(EnemyAIState.CHASE);
      }
      break;
    }

    case EnemyAIState.CHASE: {
      if (canSeePlayer) {
        if (distToPlayer <= config.combat.preferredAttackDist + 3.0) {
          transitionTo(EnemyAIState.ATTACK);
        }
      } else {
        const dx = bb.lastKnownX - enemyPos.x;
        const dz = bb.lastKnownZ - enemyPos.z;
        if (dx * dx + dz * dz < 1.35 * 1.35 || bb.lostSightTimer > 5.0) {
          bb.investigateTimer = 4.2;
          transitionTo(EnemyAIState.INVESTIGATE);
        }
      }
      break;
    }

    case EnemyAIState.TAKE_COVER: {
      if (canSeePlayer && distToPlayer < 4.5) {
        // Too close to sit behind barrier -> fight immediately
        transitionTo(EnemyAIState.ATTACK);
        break;
      }
      if (!bb.activeCover || bb.coverHoldTimer <= 0) {
        if (canSeePlayer) {
          transitionTo(EnemyAIState.ATTACK);
        } else if (bb.hasLastKnown) {
          bb.investigateTimer = 4.0;
          transitionTo(EnemyAIState.INVESTIGATE);
        } else {
          transitionTo(EnemyAIState.RETURN_TO_PATROL);
        }
      }
      break;
    }

    case EnemyAIState.INVESTIGATE: {
      if (canSeePlayer) {
        onCombatSpotted();
        transitionTo(
          distToPlayer <= config.combat.effectiveRangeMeters
            ? EnemyAIState.ATTACK
            : EnemyAIState.CHASE
        );
      } else if (bb.investigateTimer <= 0) {
        bb.hasLastKnown = false;
        transitionTo(EnemyAIState.RETURN_TO_PATROL);
      }
      break;
    }

    case EnemyAIState.RETURN_TO_PATROL: {
      if (canSeePlayer) {
        bb.alertTimer = 0.2;
        transitionTo(EnemyAIState.ALERT);
        onCombatSpotted();
        break;
      }
      const targetX =
        config.waypoints.length > 0 ? config.waypoints[0].x : config.spawnX;
      const targetZ =
        config.waypoints.length > 0 ? config.waypoints[0].z : config.spawnZ;
      const dx = targetX - enemyPos.x;
      const dz = targetZ - enemyPos.z;
      if (dx * dx + dz * dz < 1.1 * 1.1) {
        bb.waypointIndex = 0;
        bb.waypointPauseTimer = 1.0;
        transitionTo(
          config.waypoints.length > 0 ? EnemyAIState.PATROL : EnemyAIState.IDLE
        );
      }
      break;
    }
  }
}
