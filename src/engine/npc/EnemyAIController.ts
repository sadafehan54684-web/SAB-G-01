import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { CollisionWorld } from '../player/CollisionWorld';
import { GraphicsPreset } from '../types';
import {
  DamageableTarget,
  DamageHitContext,
} from '../weapon/types';
import { CoverPointSystem } from './CoverPointSystem';
import { EnemyCombatController } from './EnemyCombatController';
import { EnemyDetectionSystem } from './EnemyDetectionSystem';
import {
  createInitialBlackboard,
  EnemyBlackboard,
  evaluateEnemyStateTransitions,
} from './EnemyStateMachine';
import { NPCAnimationController } from './NPCAnimationController';
import { NPC_PRESET_TUNING } from './NPCConfig';
import {
  DetectionResult,
  EnemyAIState,
  EnemySoldierRig,
  EnemySpawnConfig,
  NPCAnimClip,
  NPCPresetTuning,
} from './types';

const ENEMY_RADIUS = 0.34;
const ENEMY_HEIGHT = 1.76;
const ENEMY_STEP_HEIGHT = 0.24;

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * Self-contained single Enemy AI agent integrating:
 * - State machine (IDLE, PATROL, ALERT, INVESTIGATE, CHASE, ATTACK, TAKE_COVER, RETURN_TO_PATROL, DEAD)
 * - Staggered visibility evaluation + CollisionWorld obstacle collision
 * - Shared weapon combat, damage target bounds, hit reaction, and death cleanup
 */
export class EnemyAIController {
  public readonly config: EnemySpawnConfig;
  public readonly rig: EnemySoldierRig;
  public readonly damageTarget: DamageableTarget;

  private readonly animator = new NPCAnimationController();
  private readonly combat = new EnemyCombatController();
  private readonly blackboard: EnemyBlackboard;
  private readonly coverSystem: CoverPointSystem;
  private readonly detectionSystem: EnemyDetectionSystem;

  private readonly position = new THREE.Vector3();
  private readonly prevPos = new THREE.Vector3();
  private bodyYaw = 0;
  private currentSpeed = 0;
  private health = 100;
  private decisionAccumulator = 0;
  private stuckStrafeDir: -1 | 1 = 1;
  private stuckTimer = 0;
  private canSeePlayerCached = false;
  private distToPlayerCached = 999;

  private readonly detectionResult: DetectionResult = {
    canSeeTarget: false,
    distanceSq: 999999,
    distance: 999,
    inFov: false,
    hasLineOfSight: false,
  };

  constructor(
    config: EnemySpawnConfig,
    rig: EnemySoldierRig,
    coverSystem: CoverPointSystem,
    detectionSystem: EnemyDetectionSystem,
    initialStaggerOffsetSec: number
  ) {
    this.config = config;
    this.rig = rig;
    this.coverSystem = coverSystem;
    this.detectionSystem = detectionSystem;
    this.blackboard = createInitialBlackboard(config);
    this.decisionAccumulator = initialStaggerOffsetSec;

    this.damageTarget = {
      id: config.id,
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
      minZ: 0,
      maxZ: 0,
      isActive: () => this.blackboard.state !== EnemyAIState.DEAD,
      applyDamage: (ctx) => this.handleIncomingDamage(ctx),
    };

    this.reset(initialStaggerOffsetSec);
  }

  public isDead(): boolean {
    return this.blackboard.state === EnemyAIState.DEAD;
  }

  public getState(): EnemyAIState {
    return this.blackboard.state;
  }

  public getPosition(): THREE.Vector3 {
    return this.position;
  }

  public alertToPosition(x: number, y: number, z: number): void {
    if (this.blackboard.state === EnemyAIState.DEAD) return;
    this.blackboard.lastKnownX = x;
    this.blackboard.lastKnownY = y;
    this.blackboard.lastKnownZ = z;
    this.blackboard.hasLastKnown = true;
    this.blackboard.takeDamageAlertTimer = 6.0;
    if (
      this.blackboard.state === EnemyAIState.IDLE ||
      this.blackboard.state === EnemyAIState.PATROL ||
      this.blackboard.state === EnemyAIState.RETURN_TO_PATROL
    ) {
      this.blackboard.state = EnemyAIState.CHASE;
      this.blackboard.stateElapsed = 0;
    }
  }

  public reset(staggerOffsetSec = 0): void {
    this.position.set(this.config.spawnX, this.config.spawnY, this.config.spawnZ);
    this.prevPos.copy(this.position);
    this.bodyYaw = this.config.spawnYaw;
    this.currentSpeed = 0;
    this.health = this.config.maxHealth;
    this.canSeePlayerCached = false;
    this.distToPlayerCached = 999;
    this.decisionAccumulator = staggerOffsetSec;
    this.stuckTimer = 0;

    const fresh = createInitialBlackboard(this.config);
    Object.assign(this.blackboard, fresh);

    this.animator.reset();
    this.combat.reset();

    this.rig.root.visible = true;
    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;
    this.rig.pelvis.position.set(0, 0.92, 0);
    this.rig.pelvis.rotation.set(0, 0, 0);
    this.rig.spine.rotation.set(0, 0, 0);
    this.rig.neck.rotation.set(0, 0, 0);
    this.rig.leftHip.rotation.set(0, 0, 0);
    this.rig.rightHip.rotation.set(0, 0, 0);
    this.rig.leftKnee.rotation.set(0.05, 0, 0);
    this.rig.rightKnee.rotation.set(0.05, 0, 0);
    this.rig.leftAnkle.rotation.set(0, 0, 0);
    this.rig.rightAnkle.rotation.set(0, 0, 0);
    this.rig.syncPose?.();
    this.rig.muzzleFlashMesh.visible = false;

    this.syncDamageTargetBounds();
  }

  public applyPreset(preset: GraphicsPreset): void {
    const tuning = NPC_PRESET_TUNING[preset];
    for (let i = 0; i < this.rig.allMeshes.length; i++) {
      this.rig.allMeshes[i].castShadow = tuning.castShadows;
    }
    for (let i = 0; i < this.rig.detailMeshes.length; i++) {
      this.rig.detailMeshes[i].visible = tuning.showDetailAccents;
    }
    if (!tuning.enableEnemyMuzzleFlash) {
      this.rig.muzzleFlashMesh.visible = false;
    }
  }

  private handleIncomingDamage(ctx: DamageHitContext): void {
    if (this.blackboard.state === EnemyAIState.DEAD) return;

    this.health = Math.max(0, this.health - ctx.damage);
    this.animator.triggerHitReaction();

    // Estimate general threat origin backward along incoming shot vector
    this.blackboard.lastKnownX = this.position.x - ctx.dirX * 10;
    this.blackboard.lastKnownY = this.position.y;
    this.blackboard.lastKnownZ = this.position.z - ctx.dirZ * 10;
    this.blackboard.hasLastKnown = true;
    this.blackboard.takeDamageAlertTimer = 2.0;

    if (this.health <= 0) {
      this.blackboard.state = EnemyAIState.DEAD;
      this.blackboard.stateElapsed = 0;
      this.currentSpeed = 0;
      this.rig.muzzleFlashMesh.visible = false;
      this.coverSystem.releaseForEnemy(this.config.id);
    }
  }

  public update(
    dt: number,
    tuning: NPCPresetTuning,
    playerPos: THREE.Vector3,
    playerChestYOffset: number,
    playerTarget: DamageableTarget | null,
    playerAlive: boolean,
    collisionWorld: CollisionWorld,
    audioSystem: WeaponAudioSystem
  ): void {
    const bb = this.blackboard;
    bb.stateElapsed += dt;

    if (bb.state === EnemyAIState.DEAD) {
      this.combat.updateVisualTimers(dt, this.rig, false);
      this.animator.updateEnemy(
        this.rig,
        NPCAnimClip.DEATH,
        dt,
        0,
        false,
        tuning.preset === GraphicsPreset.LOW
      );
      return;
    }

    // Countdown timers
    if (bb.waypointPauseTimer > 0) bb.waypointPauseTimer = Math.max(0, bb.waypointPauseTimer - dt);
    if (bb.alertTimer > 0) bb.alertTimer = Math.max(0, bb.alertTimer - dt);
    if (bb.investigateTimer > 0) bb.investigateTimer = Math.max(0, bb.investigateTimer - dt);
    if (bb.coverHoldTimer > 0) bb.coverHoldTimer = Math.max(0, bb.coverHoldTimer - dt);
    if (bb.coverCooldownTimer > 0) bb.coverCooldownTimer = Math.max(0, bb.coverCooldownTimer - dt);
    if (bb.takeDamageAlertTimer > 0) {
      bb.takeDamageAlertTimer = Math.max(0, bb.takeDamageAlertTimer - dt);
    }

    // Distance-based AI tick throttling for mobile CPU headroom
    const dxP = playerPos.x - this.position.x;
    const dzP = playerPos.z - this.position.z;
    const distToPlayer = Math.hypot(dxP, dzP);
    this.distToPlayerCached = distToPlayer;

    const decisionInterval =
      distToPlayer > tuning.fullDetailAiRangeMeters
        ? tuning.aiDecisionIntervalSec * 2.5
        : tuning.aiDecisionIntervalSec;

    this.decisionAccumulator += dt;
    if (this.decisionAccumulator >= decisionInterval) {
      this.decisionAccumulator = 0;
      const ignoreFov =
        bb.state === EnemyAIState.ALERT ||
        bb.state === EnemyAIState.ATTACK ||
        bb.state === EnemyAIState.CHASE ||
        bb.state === EnemyAIState.TAKE_COVER ||
        bb.takeDamageAlertTimer > 0;

      const det = playerAlive
        ? this.detectionSystem.evaluate(
            this.position,
            this.bodyYaw,
            playerPos,
            playerChestYOffset,
            this.config.detectionRange,
            this.config.fovHalfAngleRad,
            collisionWorld,
            this.detectionResult,
            ignoreFov
          )
        : this.detectionResult;

      if (!playerAlive) {
        det.canSeeTarget = false;
      }

      this.canSeePlayerCached = det.canSeeTarget;
      if (det.canSeeTarget) {
        bb.lostSightTimer = 0;
        bb.lastKnownX = playerPos.x;
        bb.lastKnownY = playerPos.y;
        bb.lastKnownZ = playerPos.z;
        bb.hasLastKnown = true;
      } else {
        bb.lostSightTimer += decisionInterval;
      }

      evaluateEnemyStateTransitions(
        bb,
        this.config,
        this.position,
        playerAlive,
        det.canSeeTarget,
        distToPlayer,
        this.health / this.config.maxHealth,
        tuning.preset === GraphicsPreset.LOW,
        () => {
          const cov = this.coverSystem.acquireBestCover(
            this.config.id,
            this.position,
            playerPos,
            collisionWorld
          );
          bb.activeCover = cov;
          return cov;
        },
        () => {
          this.coverSystem.releaseForEnemy(this.config.id);
          bb.activeCover = null;
        },
        () => {
          this.combat.notifyTargetAcquired(this.config.combat);
        }
      );
    }

    // Determine movement & facing targets per active AI state
    let moveTargetX = this.position.x;
    let moveTargetZ = this.position.z;
    let desiredMoveSpeed = 0;
    let faceTargetX = this.position.x + Math.sin(this.bodyYaw);
    let faceTargetZ = this.position.z + Math.cos(this.bodyYaw);
    let isAiming = false;
    let clip = NPCAnimClip.IDLE;

    switch (bb.state) {
      case EnemyAIState.IDLE: {
        clip = NPCAnimClip.IDLE;
        break;
      }

      case EnemyAIState.PATROL: {
        const wps = this.config.waypoints;
        if (wps.length > 0) {
          const wp = wps[bb.waypointIndex % wps.length];
          const wpDx = wp.x - this.position.x;
          const wpDz = wp.z - this.position.z;
          const wpDistSq = wpDx * wpDx + wpDz * wpDz;
          if (wpDistSq < 0.55 * 0.55) {
            if (!bb.isWaitingAtWaypoint) {
              bb.isWaitingAtWaypoint = true;
              bb.waypointPauseTimer = wp.pauseSec ?? 1.2;
            } else if (bb.waypointPauseTimer <= 0) {
              bb.isWaitingAtWaypoint = false;
              bb.waypointIndex = (bb.waypointIndex + 1) % wps.length;
            }
            clip = NPCAnimClip.IDLE;
          } else {
            bb.isWaitingAtWaypoint = false;
            moveTargetX = wp.x;
            moveTargetZ = wp.z;
            faceTargetX = wp.x;
            faceTargetZ = wp.z;
            desiredMoveSpeed = this.config.patrolSpeed;
            clip = NPCAnimClip.WALK;
          }
        }
        break;
      }

      case EnemyAIState.ALERT: {
        isAiming = true;
        clip = NPCAnimClip.AIM;
        faceTargetX = bb.hasLastKnown ? bb.lastKnownX : playerPos.x;
        faceTargetZ = bb.hasLastKnown ? bb.lastKnownZ : playerPos.z;
        break;
      }

      case EnemyAIState.ATTACK: {
        isAiming = true;
        clip = NPCAnimClip.AIM;
        faceTargetX = this.canSeePlayerCached ? playerPos.x : bb.lastKnownX;
        faceTargetZ = this.canSeePlayerCached ? playerPos.z : bb.lastKnownZ;
        // Maintain tactical engagement distance
        if (this.canSeePlayerCached && distToPlayer > this.config.combat.preferredAttackDist + 3.5) {
          moveTargetX = playerPos.x;
          moveTargetZ = playerPos.z;
          desiredMoveSpeed = this.config.patrolSpeed * 1.15;
          clip = NPCAnimClip.WALK;
        }
        break;
      }

      case EnemyAIState.CHASE: {
        isAiming = true;
        moveTargetX = this.canSeePlayerCached ? playerPos.x : bb.lastKnownX;
        moveTargetZ = this.canSeePlayerCached ? playerPos.z : bb.lastKnownZ;
        faceTargetX = moveTargetX;
        faceTargetZ = moveTargetZ;
        desiredMoveSpeed = this.config.chaseSpeed;
        clip = NPCAnimClip.RUN;
        break;
      }

      case EnemyAIState.TAKE_COVER: {
        isAiming = true;
        faceTargetX = playerPos.x;
        faceTargetZ = playerPos.z;
        if (bb.activeCover) {
          const covDx = bb.activeCover.x - this.position.x;
          const covDz = bb.activeCover.z - this.position.z;
          if (covDx * covDx + covDz * covDz > 0.45 * 0.45) {
            moveTargetX = bb.activeCover.x;
            moveTargetZ = bb.activeCover.z;
            desiredMoveSpeed = this.config.chaseSpeed;
            clip = NPCAnimClip.RUN;
          } else {
            clip = NPCAnimClip.AIM;
          }
        }
        break;
      }

      case EnemyAIState.INVESTIGATE: {
        isAiming = true;
        const invDx = bb.lastKnownX - this.position.x;
        const invDz = bb.lastKnownZ - this.position.z;
        if (invDx * invDx + invDz * invDz > 0.85 * 0.85) {
          moveTargetX = bb.lastKnownX;
          moveTargetZ = bb.lastKnownZ;
          faceTargetX = bb.lastKnownX;
          faceTargetZ = bb.lastKnownZ;
          desiredMoveSpeed = this.config.patrolSpeed * 1.1;
          clip = NPCAnimClip.WALK;
        } else {
          // Sweep look around last known position
          const scanYaw = this.config.spawnYaw + Math.sin(bb.stateElapsed * 1.8) * 1.1;
          faceTargetX = this.position.x + Math.sin(scanYaw);
          faceTargetZ = this.position.z + Math.cos(scanYaw);
          clip = NPCAnimClip.AIM;
        }
        break;
      }

      case EnemyAIState.RETURN_TO_PATROL: {
        const retX =
          this.config.waypoints.length > 0
            ? this.config.waypoints[0].x
            : this.config.spawnX;
        const retZ =
          this.config.waypoints.length > 0
            ? this.config.waypoints[0].z
            : this.config.spawnZ;
        moveTargetX = retX;
        moveTargetZ = retZ;
        faceTargetX = retX;
        faceTargetZ = retZ;
        desiredMoveSpeed = this.config.patrolSpeed;
        clip = NPCAnimClip.WALK;
        break;
      }
    }

    // Apply CollisionWorld-safe movement with mild wall-corner avoidance
    this.prevPos.copy(this.position);
    let actualSpeed = 0;

    if (desiredMoveSpeed > 0.05) {
      let dirX = moveTargetX - this.position.x;
      let dirZ = moveTargetZ - this.position.z;
      const len = Math.hypot(dirX, dirZ);
      if (len > 0.05) {
        dirX /= len;
        dirZ /= len;

        // If blocked against a corner, gently bias tangentially
        if (this.stuckTimer > 0) {
          this.stuckTimer = Math.max(0, this.stuckTimer - dt);
          const rx = -dirZ * this.stuckStrafeDir;
          const rz = dirX * this.stuckStrafeDir;
          dirX = dirX * 0.55 + rx * 0.83;
          dirZ = dirZ * 0.55 + rz * 0.83;
          const nLen = Math.hypot(dirX, dirZ) || 1;
          dirX /= nLen;
          dirZ /= nLen;
        }

        this.currentSpeed = THREE.MathUtils.damp(
          this.currentSpeed,
          desiredMoveSpeed,
          10,
          dt
        );
        this.position.x += dirX * this.currentSpeed * dt;
        this.position.z += dirZ * this.currentSpeed * dt;

        const { groundY } = collisionWorld.resolveCharacter(
          this.position,
          ENEMY_RADIUS,
          ENEMY_HEIGHT,
          ENEMY_STEP_HEIGHT
        );
        this.position.y = groundY;

        const movedDist = Math.hypot(
          this.position.x - this.prevPos.x,
          this.position.z - this.prevPos.z
        );
        const expectedDist = this.currentSpeed * dt;
        actualSpeed = movedDist / Math.max(dt, 0.001);

        if (expectedDist > 0.01 && movedDist < expectedDist * 0.25) {
          if (this.stuckTimer <= 0) {
            this.stuckStrafeDir = this.stuckStrafeDir === 1 ? -1 : 1;
            this.stuckTimer = 0.55;
          }
        }
      }
    } else {
      this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, 0, 12, dt);
      const { groundY } = collisionWorld.resolveCharacter(
        this.position,
        ENEMY_RADIUS,
        ENEMY_HEIGHT,
        ENEMY_STEP_HEIGHT
      );
      this.position.y = groundY;
    }

    // Smooth yaw orientation toward face target
    const fdx = faceTargetX - this.position.x;
    const fdz = faceTargetZ - this.position.z;
    if (fdx * fdx + fdz * fdz > 0.01) {
      const targetYaw = Math.atan2(fdx, fdz);
      const diff = shortestAngleDiff(this.bodyYaw, targetYaw);
      const turnLambda = isAiming ? 11 : 7;
      this.bodyYaw += diff * (1 - Math.exp(-turnLambda * dt));
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.bodyYaw;
    this.syncDamageTargetBounds();

    // Update combat firing (only when Attacking / Cover peeking with LOS)
    const canFire =
      playerAlive &&
      this.canSeePlayerCached &&
      (bb.state === EnemyAIState.ATTACK ||
        (bb.state === EnemyAIState.TAKE_COVER && bb.coverHoldTimer < 1.2));

    this.combat.updateVisualTimers(dt, this.rig, tuning.enableEnemyMuzzleFlash);
    this.combat.updateCombat(
      dt,
      canFire,
      this.position,
      this.rig,
      this.config.combat,
      playerTarget,
      playerPos,
      playerChestYOffset,
      collisionWorld,
      audioSystem,
      tuning.enableEnemyMuzzleFlash,
      () => this.animator.triggerFireRecoil()
    );

    // Update procedural limb & weapon animations
    this.animator.updateEnemy(
      this.rig,
      clip,
      dt,
      actualSpeed,
      isAiming,
      tuning.preset === GraphicsPreset.LOW
    );
  }

  private syncDamageTargetBounds(): void {
    const r = 0.34;
    this.damageTarget.minX = this.position.x - r;
    this.damageTarget.maxX = this.position.x + r;
    this.damageTarget.minY = this.position.y;
    this.damageTarget.maxY = this.position.y + 1.76;
    this.damageTarget.minZ = this.position.z - r;
    this.damageTarget.maxZ = this.position.z + r;
  }
}
