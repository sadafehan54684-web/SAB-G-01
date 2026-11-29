import * as THREE from 'three';
import { CollisionWorld } from '../player/CollisionWorld';
import { WeaponRaycastHit } from '../weapon/types';
import { COMPOUND_COVER_TEMPLATES } from './NPCConfig';
import { CoverPoint } from './types';

/**
 * Lightweight tactical cover-point manager using predefined compound barriers
 * and interior door jambs. Prevents enemies from stacking on the same cover
 * or selecting cover across solid building walls, with zero runtime allocations.
 */
export class CoverPointSystem {
  private readonly coverPoints: CoverPoint[];
  private readonly pathHit: WeaponRaycastHit = {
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

  constructor(
    coverTemplates: readonly Omit<CoverPoint, 'occupiedById'>[] = COMPOUND_COVER_TEMPLATES
  ) {
    this.coverPoints = coverTemplates.map((tpl) => ({
      ...tpl,
      occupiedById: null,
    }));
  }

  public releaseAll(): void {
    for (let i = 0; i < this.coverPoints.length; i++) {
      this.coverPoints[i].occupiedById = null;
    }
  }

  public releaseForEnemy(enemyId: string): void {
    for (let i = 0; i < this.coverPoints.length; i++) {
      if (this.coverPoints[i].occupiedById === enemyId) {
        this.coverPoints[i].occupiedById = null;
      }
    }
  }

  /**
   * Finds and reserves the nearest unoccupied, wall-unobstructed cover point
   * within maxSearchRadius that actually shields the enemy from the threat direction.
   */
  public acquireBestCover(
    enemyId: string,
    enemyPos: THREE.Vector3,
    threatPos: THREE.Vector3,
    collisionWorld?: CollisionWorld,
    maxSearchRadius = 11.5
  ): CoverPoint | null {
    this.releaseForEnemy(enemyId);

    const maxSq = maxSearchRadius * maxSearchRadius;
    let bestPoint: CoverPoint | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let i = 0; i < this.coverPoints.length; i++) {
      const pt = this.coverPoints[i];
      if (pt.occupiedById !== null) continue;

      const toEnemyX = pt.x - enemyPos.x;
      const toEnemyZ = pt.z - enemyPos.z;
      const enemyDistSq = toEnemyX * toEnemyX + toEnemyZ * toEnemyZ;
      if (enemyDistSq > maxSq) continue;

      // Ensure cover point shields from the player's current angle
      const toThreatX = threatPos.x - pt.x;
      const toThreatZ = threatPos.z - pt.z;
      const threatDist = Math.hypot(toThreatX, toThreatZ);
      if (threatDist < 3.0) continue; // Don't take cover right on top of the threat

      const shieldAlignment =
        (toThreatX / threatDist) * pt.shieldDirX +
        (toThreatZ / threatDist) * pt.shieldDirZ;

      if (shieldAlignment < 0.32) continue;

      // Reject cover points separated from the enemy by solid walls
      if (collisionWorld && enemyDistSq > 0.6 * 0.6) {
        const ox = enemyPos.x;
        const oy = enemyPos.y + 1.15;
        const oz = enemyPos.z;
        const dx = pt.x - ox;
        const dy = pt.y + 1.15 - oy;
        const dz = pt.z - oz;
        const pathDist = Math.hypot(dx, dy, dz);
        if (pathDist > 0.5) {
          const blocked = collisionWorld.raycastHit(
            ox,
            oy,
            oz,
            dx / pathDist,
            dy / pathDist,
            dz / pathDist,
            pathDist - 0.3,
            this.pathHit
          );
          if (blocked) continue;
        }
      }

      // Prefer closer cover points with strong frontal shielding
      const score = enemyDistSq - shieldAlignment * 6.0;
      if (score < bestScore) {
        bestScore = score;
        bestPoint = pt;
      }
    }

    if (bestPoint) {
      bestPoint.occupiedById = enemyId;
    }
    return bestPoint;
  }
}
