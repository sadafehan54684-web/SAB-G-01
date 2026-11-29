import * as THREE from 'three';
import { CollisionWorld } from '../player/CollisionWorld';
import { WeaponRaycastHit } from '../weapon/types';
import { DetectionResult } from './types';

/**
 * Lightweight, zero-allocation visibility sensor evaluating distance,
 * horizontal field-of-view cone, and single CollisionWorld raycast LOS.
 */
export class EnemyDetectionSystem {
  private readonly rayHit: WeaponRaycastHit = {
    hit: false,
    distance: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    surface: 'concrete',
    targetId: null,
  };

  public evaluate(
    enemyPos: THREE.Vector3,
    enemyYaw: number,
    targetPos: THREE.Vector3,
    targetChestYOffset: number,
    maxRange: number,
    fovHalfAngleRad: number,
    collisionWorld: CollisionWorld,
    outResult: DetectionResult,
    ignoreFov = false
  ): DetectionResult {
    outResult.canSeeTarget = false;
    outResult.inFov = false;
    outResult.hasLineOfSight = false;

    const dx = targetPos.x - enemyPos.x;
    const dz = targetPos.z - enemyPos.z;
    const distSq = dx * dx + dz * dz;
    outResult.distanceSq = distSq;

    if (distSq > maxRange * maxRange) {
      outResult.distance = Math.sqrt(distSq);
      return outResult;
    }

    const horizDist = Math.sqrt(distSq);
    outResult.distance = horizDist;

    if (horizDist < 0.05) {
      outResult.inFov = true;
      outResult.hasLineOfSight = true;
      outResult.canSeeTarget = true;
      return outResult;
    }

    // Horizontal FOV check against enemy forward (+Z in local rig space -> sin(yaw), cos(yaw))
    let inFov = ignoreFov;
    if (!inFov) {
      const fwdX = Math.sin(enemyYaw);
      const fwdZ = Math.cos(enemyYaw);
      const invHoriz = 1 / horizDist;
      const dot = fwdX * (dx * invHoriz) + fwdZ * (dz * invHoriz);
      // Close-quarters proximity (< 3.2m) also detects peripheral movement/footsteps
      inFov = dot >= Math.cos(fovHalfAngleRad) || horizDist < 3.2;
    }
    outResult.inFov = inFov;
    if (!inFov) {
      return outResult;
    }

    // Eye-to-chest 3D LOS raycast through CollisionWorld (blocks through walls, doors, crates)
    const eyeX = enemyPos.x;
    const eyeY = enemyPos.y + 1.56;
    const eyeZ = enemyPos.z;
    const tgtY = targetPos.y + targetChestYOffset;
    const dy = tgtY - eyeY;
    const totalDist = Math.sqrt(distSq + dy * dy);
    if (totalDist < 0.15) {
      outResult.hasLineOfSight = true;
      outResult.canSeeTarget = true;
      return outResult;
    }

    const invTotal = 1 / totalDist;
    const blocked = collisionWorld.raycastHit(
      eyeX,
      eyeY,
      eyeZ,
      dx * invTotal,
      dy * invTotal,
      dz * invTotal,
      Math.max(0.1, totalDist - 0.2),
      this.rayHit
    );

    outResult.hasLineOfSight = !blocked;
    outResult.canSeeTarget = !blocked;
    return outResult;
  }
}
