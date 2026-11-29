import * as THREE from 'three';
import { MissionEnvironmentId } from '../mission/types';
import { GraphicsPreset } from '../types';
import { HitSurfaceType, WeaponRaycastHit } from '../weapon/types';

export interface SolidBoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksCamera: boolean;
  /** Minimum preset tier at which this collider is active (for preset-scaled props) */
  minPresetLevel: 0 | 1 | 2;
  surface?: HitSurfaceType;
}

export interface FloorSlab {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

function presetToLevel(preset: GraphicsPreset): 0 | 1 | 2 {
  if (preset === GraphicsPreset.HIGH) return 2;
  if (preset === GraphicsPreset.MEDIUM) return 1;
  return 0;
}

/**
 * Lightweight 2.5D AABB & floor-slab collision solver aligned to the active
 * mission environment (Compound or Abandoned Factory). Zero physics-engine overhead.
 */
export class CollisionWorld {
  private readonly colliders: SolidBoxCollider[] = [];
  private readonly floorSlabs: FloorSlab[] = [];
  private activeLevel: 0 | 1 | 2 = 0;
  private environmentId: MissionEnvironmentId = 'compound';

  constructor(
    initialPreset: GraphicsPreset,
    initialEnvironment: MissionEnvironmentId = 'compound'
  ) {
    this.activeLevel = presetToLevel(initialPreset);
    this.setEnvironment(initialEnvironment);
  }

  public setPreset(preset: GraphicsPreset): void {
    this.activeLevel = presetToLevel(preset);
  }

  public setEnvironment(environmentId: MissionEnvironmentId): void {
    this.environmentId = environmentId;
    this.colliders.length = 0;
    this.floorSlabs.length = 0;
    if (environmentId === 'abandoned_factory') {
      this.populateAbandonedFactoryColliders();
    } else {
      this.populateCompoundColliders();
    }
  }

  private addBox(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    blocksCamera = true,
    minPresetLevel: 0 | 1 | 2 = 0,
    surface: HitSurfaceType = 'concrete'
  ): void {
    this.colliders.push({
      minX,
      maxX,
      minY,
      maxY,
      minZ,
      maxZ,
      blocksCamera,
      minPresetLevel,
      surface,
    });
  }

  private addCenteredBox(
    cx: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    baseY = 0,
    rotY = 0,
    blocksCamera = true,
    minPresetLevel: 0 | 1 | 2 = 0,
    surface: HitSurfaceType = 'concrete'
  ): void {
    // Compute conservative axis-aligned bounding box for rotated static props
    const absCos = Math.abs(Math.cos(rotY));
    const absSin = Math.abs(Math.sin(rotY));
    const halfX = (sx * absCos + sz * absSin) * 0.5;
    const halfZ = (sx * absSin + sz * absCos) * 0.5;
    this.addBox(
      cx - halfX,
      cx + halfX,
      baseY,
      baseY + sy,
      cz - halfZ,
      cz + halfZ,
      blocksCamera,
      minPresetLevel,
      surface
    );
  }

  private addFloor(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    topY: number
  ): void {
    this.floorSlabs.push({ minX, maxX, minZ, maxZ, topY });
  }

  private populateCompoundColliders(): void {
    const floorY = 0.16;
    const wallTop = 3.61;

    // 1. Floor Slabs & Entrance Steps
    this.addFloor(-10.0, 10.0, 1.2, 3.0, 0.06); // Front sidewalk apron
    this.addFloor(-2.4, 2.4, 2.2, 4.6, 0.06); // Front concrete walkway
    this.addFloor(-9.25, 9.25, -11.25, 1.25, floorY); // Building plinth
    this.addFloor(-8.85, 8.85, -10.85, 0.85, 0.19); // Interior screed floor slab
    this.addFloor(-2.1, 2.1, 1.25, 2.5, 0.12); // Front step 1
    this.addFloor(-1.7, 1.7, 1.12, 1.78, 0.16); // Front step 2
    this.addFloor(-1.5, 1.5, -12.2, -11.0, 0.10); // Rear step

    // 2. Building Exterior Walls & Door Headers
    // South Facade (entrance opening x: -1.10 to +1.10)
    this.addBox(-9.16, -1.10, floorY, wallTop, 0.84, 1.16);
    this.addBox(1.10, 9.16, floorY, wallTop, 0.84, 1.16);
    this.addBox(-1.10, 1.10, 2.76, wallTop, 0.84, 1.16); // Main entrance header

    // North Facade (rear exit opening x: -0.90 to +0.90)
    this.addBox(-9.16, -0.90, floorY, wallTop, -11.16, -10.84);
    this.addBox(0.90, 9.16, floorY, wallTop, -11.16, -10.84);
    this.addBox(-0.90, 0.90, 2.66, wallTop, -11.16, -10.84); // Rear door header

    // West & East Facades
    this.addBox(-9.16, -8.84, floorY, wallTop, -11.16, 1.16);
    this.addBox(8.84, 9.16, floorY, wallTop, -11.16, 1.16);

    // 3. Interior Corridor & Room Partitions (doorways 1.5m-1.6m wide)
    // West Corridor Wall (x = -1.80, openings at z [-8.74..-7.14] & [-2.94..-1.34])
    this.addBox(-1.91, -1.69, floorY, wallTop, -10.84, -8.74);
    this.addBox(-1.91, -1.69, floorY, wallTop, -7.14, -2.94);
    this.addBox(-1.91, -1.69, floorY, wallTop, -1.34, 0.84);
    this.addBox(-1.91, -1.69, 2.61, wallTop, -8.74, -7.14);
    this.addBox(-1.91, -1.69, 2.61, wallTop, -2.94, -1.34);

    // East Corridor Wall (x = +1.80, openings at z [-8.74..-7.14] & [-2.94..-1.34])
    this.addBox(1.69, 1.91, floorY, wallTop, -10.84, -8.74);
    this.addBox(1.69, 1.91, floorY, wallTop, -7.14, -2.94);
    this.addBox(1.69, 1.91, floorY, wallTop, -1.34, 0.84);
    this.addBox(1.69, 1.91, 2.61, wallTop, -8.74, -7.14);
    this.addBox(1.69, 1.91, 2.61, wallTop, -2.94, -1.34);

    // West Wing Divider (z = -4.80, doorway x [-6.09..-4.59])
    this.addBox(-8.84, -6.09, floorY, wallTop, -4.91, -4.69);
    this.addBox(-4.59, -1.90, floorY, wallTop, -4.91, -4.69);
    this.addBox(-6.09, -4.59, 2.61, wallTop, -4.91, -4.69);

    // East Wing Divider (z = -4.80, doorway x [+4.65..+6.15])
    this.addBox(1.90, 4.65, floorY, wallTop, -4.91, -4.69);
    this.addBox(6.15, 8.84, floorY, wallTop, -4.91, -4.69);
    this.addBox(4.65, 6.15, 2.61, wallTop, -4.91, -4.69);

    // Building Roof Slab (blocks camera and caps indoor jumps)
    this.addBox(-9.25, 9.25, wallTop, 4.25, -11.25, 1.25, true, 0);

    // Interior Detail Desks (active on MEDIUM/HIGH)
    this.addCenteredBox(6.8, -1.8, 2.2, 0.85, 0.65, floorY, 0, false, 1);
    this.addCenteredBox(-5.5, -7.9, 2.4, 0.85, 0.75, floorY, 0, false, 1);

    // 4. Compound Perimeter Walls & Main Gatehouse
    this.addBox(-24.2, 24.2, 0, 3.05, -20.22, -19.78); // North
    this.addBox(-24.22, -23.78, 0, 3.05, -20.2, 24.2); // West
    this.addBox(23.78, 24.22, 0, 3.05, -20.2, 24.2); // East
    this.addBox(-24.2, -3.55, 0, 3.05, 23.78, 24.22); // South-West
    this.addBox(3.55, 24.2, 0, 3.05, 23.78, 24.22); // South-East

    // Gatehouse booth (x: -7.6..-4.8, z: 20.5..23.1)
    this.addBox(-7.65, -4.8, 0, 2.85, 20.45, 23.15);

    // Outer approach road boundary (prevents walking off terrain edge)
    this.addBox(-42, 42, 0, 4, -36, -34, false, 0);
    this.addBox(-42, -39, 0, 4, -36, 40, false, 0);
    this.addBox(39, 42, 0, 4, -36, 40, false, 0);
    this.addBox(-42, 42, 0, 4, 37, 40, false, 0);

    // 5. Jersey Barriers (matching CompoundLayoutBuilder placements & preset counts)
    const barrierPlacements: [number, number, number, 0 | 1 | 2][] = [
      [-2.4, 19.2, 0.25, 0],
      [2.6, 17.5, -0.2, 0],
      [-6.5, 11.2, 0, 0],
      [6.5, 11.2, 0, 0],
      [-9.5, 6.0, 0.4, 0],
      [9.5, 6.0, -0.4, 0],
      [-14.5, 14.0, Math.PI / 2, 1],
      [14.5, 14.0, Math.PI / 2, 1],
      [-14.5, 3.0, Math.PI / 2, 1],
      [14.5, 3.0, Math.PI / 2, 1],
      [-11.8, -14.5, 0, 2],
      [11.8, -14.5, 0, 2],
    ];
    for (let i = 0; i < barrierPlacements.length; i++) {
      const [bx, bz, rot, minLvl] = barrierPlacements[i];
      this.addCenteredBox(bx, bz, 2.3, 0.9, 0.64, 0.05, rot, false, minLvl);
    }

    // 6. Supply Crates (matching CompoundLayoutBuilder placements & preset counts)
    const cratePlacements: [number, number, number, 0 | 1 | 2][] = [
      [-10.8, 12.2, 0.15, 0],
      [-10.6, 13.3, -0.05, 0],
      [10.8, 12.0, -0.18, 0],
      [10.5, 13.1, 0.1, 0],
      [-15.2, -2.5, 0.05, 1],
      [-15.0, -3.6, 0.25, 1],
      [-16.4, -2.9, 1.5, 1],
      [13.5, 3.2, -0.2, 1],
      [6.4, -9.2, 0.12, 2],
      [-7.4, 0.2, 0.0, 2],
      [14.2, -12.5, 0.35, 2],
      [-14.2, -13.0, -0.2, 2],
    ];
    for (let i = 0; i < cratePlacements.length; i++) {
      const [cx, cz, rot, minLvl] = cratePlacements[i];
      const isInterior = Math.abs(cx) < 8.5 && cz > -10.5 && cz < 0.8;
      this.addCenteredBox(
        cx,
        cz,
        1.3,
        0.82,
        0.9,
        isInterior ? floorY : 0.04,
        rot,
        false,
        minLvl
      );
    }
  }

  private populateAbandonedFactoryColliders(): void {
    const floorY = 0.16;
    const wallTop = 5.56;

    // 1. Factory Floor Slabs & Loading Aprons
    this.addFloor(-12.25, 12.25, -15.25, 3.25, floorY);
    this.addFloor(-3.0, 3.0, 2.9, 4.8, 0.12);
    this.addFloor(-2.2, 2.2, -16.25, -14.95, 0.10);

    // 2. Main Factory Exterior Walls & Openings (South cargo door, North rear door, West wall breach)
    // South Facade (z = +3.0, doorway x: -2.2..+2.2)
    this.addBox(-12.17, -2.2, floorY, wallTop, 2.83, 3.17);
    this.addBox(2.2, 12.17, floorY, wallTop, 2.83, 3.17);
    this.addBox(-2.2, 2.2, 3.76, wallTop, 2.83, 3.17);

    // North Facade (z = -15.0, rear doorway x: -1.8..+1.8)
    this.addBox(-12.17, -1.8, floorY, wallTop, -15.17, -14.83);
    this.addBox(1.8, 12.17, floorY, wallTop, -15.17, -14.83);
    this.addBox(-1.8, 1.8, 3.56, wallTop, -15.17, -14.83);

    // West Facade (x = -12.0, breached walkthrough gap z: -4.5..-2.1)
    this.addBox(-12.17, -11.83, floorY, wallTop, -15.17, -4.5);
    this.addBox(-12.17, -11.83, floorY, wallTop, -2.1, 3.17);
    this.addBox(-12.17, -11.83, 2.96, wallTop, -4.5, -2.1);

    // East Facade (x = +12.0)
    this.addBox(11.83, 12.17, floorY, wallTop, -15.17, 3.17);

    // Factory Roof Slab (caps indoor camera & jumps)
    this.addBox(-12.3, 12.3, wallTop, 6.2, -15.3, 3.3, true, 0);

    // 3. Factory Interior Steel Columns, Partition, Assembly Press & Boiler Tanks
    const cols: [number, number][] = [
      [-3.2, -1.5],
      [3.2, -1.5],
      [-3.2, -7.5],
      [3.2, -7.5],
      [-3.2, -13.0],
      [3.2, -13.0],
    ];
    for (let i = 0; i < cols.length; i++) {
      this.addCenteredBox(cols[i][0], cols[i][1], 0.56, wallTop, 0.56, floorY, 0, false, 0, 'metal');
    }

    // East Wing Rusted Metal Partition (z = -5.5, x: 3.6..8.4)
    this.addBox(3.55, 8.45, floorY, floorY + 3.15, -5.66, -5.34, true, 0, 'metal');

    // West Wing Assembly Conveyor & Hydraulic Press (x: -8.8..-6.4, z: -8.6..-3.4)
    this.addBox(-8.8, -6.4, floorY, floorY + 2.95, -8.6, -3.4, false, 0, 'metal');

    // East Wing Industrial Boiler Tanks (x = 9.8, z = -11.5 & -8.8)
    this.addBox(8.85, 10.75, floorY, floorY + 3.25, -12.4, -7.9, false, 0, 'metal');

    // 4. Factory Yard Perimeter Wall (z = 26, x = +-26, z = -22; gate x: -4.2..+4.2)
    this.addBox(-26.2, 26.2, 0, 2.95, -22.22, -21.78);
    this.addBox(-26.22, -25.78, 0, 2.95, -22.2, 26.2);
    this.addBox(25.78, 26.22, 0, 2.95, -22.2, 26.2);
    this.addBox(-26.2, -4.2, 0, 2.95, 25.78, 26.22);
    this.addBox(4.2, 26.2, 0, 2.95, 25.78, 26.22);

    // West Yard Shed/Silo Structure (x: -21.9..-17.1, z: 0.3..7.7)
    this.addBox(-20.8, -18.2, 0, 3.4, 2.7, 5.3, false, 0, 'metal');
    this.addCenteredBox(-21.8, 0.4, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');
    this.addCenteredBox(-17.2, 0.4, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');
    this.addCenteredBox(-21.8, 7.6, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');
    this.addCenteredBox(-17.2, 7.6, 0.3, 3.8, 0.3, 0, 0, false, 0, 'metal');

    // Outer approach boundary
    this.addBox(-42, 42, 0, 4, -36, -34, false, 0);
    this.addBox(-42, -39, 0, 4, -36, 40, false, 0);
    this.addBox(39, 42, 0, 4, -36, 40, false, 0);
    this.addBox(-42, 42, 0, 4, 37, 40, false, 0);

    // 5. Two Static Damaged Abandoned Vehicles (NO physics, purely static AABB obstacles)
    // Vehicle 1: Damaged Utility Van near Factory Entrance (-5.4, 0, 9.2, rotY: 0.42)
    this.addCenteredBox(-5.4, 9.2, 2.1, 1.85, 4.75, 0, 0.42, false, 0, 'metal');
    // Vehicle 2: Damaged Cargo Truck near Factory Yard (8.8, 0, 16.5, rotY: -0.58)
    this.addCenteredBox(8.8, 16.5, 2.35, 2.15, 5.6, 0, -0.58, false, 0, 'metal');

    // 6. Industrial Rusted Crates (matching AbandonedFactoryBuilder cratePlacements)
    const cratePlacements: [number, number, number, 0 | 1 | 2, boolean][] = [
      [2.6, 12.6, 0.15, 0, false],
      [-11.4, 15.2, -0.22, 0, false],
      [13.4, 10.5, 0.3, 0, false],
      [1.2, -9.4, 0.1, 0, true],
      [-1.4, -2.8, -0.15, 0, true],
      [-14.5, 17.8, 0.4, 1, false],
      [15.2, 20.4, -0.1, 1, false],
      [-15.2, -6.5, 0.2, 2, false],
    ];
    for (let i = 0; i < cratePlacements.length; i++) {
      const [cx, cz, rot, minLvl, isInt] = cratePlacements[i];
      this.addCenteredBox(
        cx,
        cz,
        1.45,
        0.92,
        1.05,
        isInt ? floorY : 0.04,
        rot,
        false,
        minLvl,
        'metal'
      );
    }

    // 7. Knee-height Yard Concrete Rubble Chunks (first 10 visible across all presets)
    const rubbleChunks: [number, number, number][] = [
      [-12.8, -3.3, 1.2],
      [-9.6, 3.8, 1.1],
      [-3.6, 11.4, 1.0],
      [5.8, 13.8, 1.05],
      [11.4, 13.2, 0.9],
      [-1.8, 19.6, 1.15],
      [3.4, 21.8, 0.95],
    ];
    for (let i = 0; i < rubbleChunks.length; i++) {
      const [rx, rz, sc] = rubbleChunks[i];
      this.addCenteredBox(rx, rz, 0.95 * sc, 0.42 * sc, 0.85 * sc, 0, 0, false, 0, 'concrete');
    }
  }

  public isInsideBuilding(x: number, z: number): boolean {
    if (this.environmentId === 'abandoned_factory') {
      return x >= -12.0 && x <= 12.0 && z >= -15.0 && z <= 3.0;
    }
    return x >= -9.0 && x <= 9.0 && z >= -11.0 && z <= 1.0;
  }

  /**
   * Resolves player XZ circle collision against active solid boxes and returns
   * the highest reachable floor height + lowest ceiling constraint.
   */
  public resolveCharacter(
    pos: THREE.Vector3,
    radius: number,
    height: number,
    stepHeight: number
  ): { groundY: number; ceilingY: number } {
    // 1. Sample floor slab height beneath character
    let groundY = 0;
    const footTolerance = pos.y + stepHeight;
    for (let i = 0; i < this.floorSlabs.length; i++) {
      const slab = this.floorSlabs[i];
      if (
        pos.x + radius > slab.minX &&
        pos.x - radius < slab.maxX &&
        pos.z + radius > slab.minZ &&
        pos.z - radius < slab.maxZ &&
        slab.topY <= footTolerance &&
        slab.topY > groundY
      ) {
        groundY = slab.topY;
      }
    }

    // 2. Two-pass XZ pushout against solid boxes overlapping vertical span
    const bodyBottom = pos.y + stepHeight;
    const bodyTop = pos.y + height;

    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < this.colliders.length; i++) {
        const box = this.colliders[i];
        if (box.minPresetLevel > this.activeLevel) continue;
        if (box.maxY <= bodyBottom || box.minY >= bodyTop) continue;

        const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const overlap = radius - dist;
            pos.x += (dx / dist) * overlap;
            pos.z += (dz / dist) * overlap;
          } else {
            // Center inside AABB: push out along nearest face
            const penLeft = Math.abs(pos.x - box.minX);
            const penRight = Math.abs(box.maxX - pos.x);
            const penBack = Math.abs(pos.z - box.minZ);
            const penFront = Math.abs(box.maxZ - pos.z);
            const minPen = Math.min(penLeft, penRight, penBack, penFront);
            if (minPen === penLeft) pos.x = box.minX - radius;
            else if (minPen === penRight) pos.x = box.maxX + radius;
            else if (minPen === penBack) pos.z = box.minZ - radius;
            else pos.z = box.maxZ + radius;
          }
        }
      }
    }

    // 3. Recompute floor height and ceiling overhead at resolved XZ
    groundY = 0;
    for (let i = 0; i < this.floorSlabs.length; i++) {
      const slab = this.floorSlabs[i];
      if (
        pos.x + radius > slab.minX &&
        pos.x - radius < slab.maxX &&
        pos.z + radius > slab.minZ &&
        pos.z - radius < slab.maxZ &&
        slab.topY <= pos.y + stepHeight &&
        slab.topY > groundY
      ) {
        groundY = slab.topY;
      }
    }

    // Support standing on top of crates/barriers if jumped onto
    let ceilingY = 20;
    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];
      if (box.minPresetLevel > this.activeLevel) continue;
      if (
        pos.x + radius * 0.7 > box.minX &&
        pos.x - radius * 0.7 < box.maxX &&
        pos.z + radius * 0.7 > box.minZ &&
        pos.z - radius * 0.7 < box.maxZ
      ) {
        if (box.maxY <= pos.y + stepHeight && box.maxY > groundY) {
          groundY = box.maxY;
        }
        if (box.minY >= pos.y + 0.5 && box.minY < ceilingY) {
          ceilingY = box.minY;
        }
      }
    }

    return { groundY, ceilingY };
  }

  public canStandUp(
    x: number,
    footY: number,
    z: number,
    radius: number,
    standHeight: number
  ): boolean {
    const headTop = footY + standHeight;
    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];
      if (box.minPresetLevel > this.activeLevel) continue;
      if (
        x + radius * 0.8 > box.minX &&
        x - radius * 0.8 < box.maxX &&
        z + radius * 0.8 > box.minZ &&
        z - radius * 0.8 < box.maxZ
      ) {
        if (box.minY < headTop && box.maxY > footY + 0.8) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Analytical Ray-vs-AABB intersection for third-person camera wall collision.
   * Returns clamped safe distance along normalized ray direction.
   */
  public castCameraRay(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ): number {
    let closest = maxDist;
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e8;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e8;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e8;

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (!b.blocksCamera || b.minPresetLevel > this.activeLevel) continue;

      const tx1 = (b.minX - ox) * invDx;
      const tx2 = (b.maxX - ox) * invDx;
      let tmin = Math.min(tx1, tx2);
      let tmax = Math.max(tx1, tx2);

      const ty1 = (b.minY - oy) * invDy;
      const ty2 = (b.maxY - oy) * invDy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));

      const tz1 = (b.minZ - oz) * invDz;
      const tz2 = (b.maxZ - oz) * invDz;
      tmin = Math.max(tmin, Math.min(tz1, tz2));
      tmax = Math.min(tmax, Math.max(tz1, tz2));

      if (tmax >= Math.max(0.05, tmin) && tmin < closest) {
        closest = Math.max(0.05, tmin);
      }
    }

    return closest;
  }

  /**
   * Fast analytical Ray-vs-AABB + ground plane hitscan intersection for weapon firing.
   * Zero heap allocations; populates outHit directly.
   */
  public raycastHit(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
    outHit: WeaponRaycastHit
  ): boolean {
    outHit.hit = false;
    outHit.distance = maxDist;
    outHit.targetId = null;

    let closest = maxDist;
    let bestNx = 0;
    let bestNy = 1;
    let bestNz = 0;
    let bestSurface: HitSurfaceType = 'concrete';

    // 1. Check ground plane (y = 0) when ray points downward
    if (dy < -1e-5 && oy > 0) {
      const tGround = -oy / dy;
      if (tGround > 0.05 && tGround < closest) {
        closest = tGround;
        bestNx = 0;
        bestNy = 1;
        bestNz = 0;
        bestSurface = 'ground';
        outHit.hit = true;
      }
    }

    // 2. Check active floor slabs (plinth, steps, screed floor)
    for (let i = 0; i < this.floorSlabs.length; i++) {
      const slab = this.floorSlabs[i];
      if (dy < -1e-5 && oy > slab.topY) {
        const tSlab = (slab.topY - oy) / dy;
        if (tSlab > 0.05 && tSlab < closest) {
          const hx = ox + dx * tSlab;
          const hz = oz + dz * tSlab;
          if (hx >= slab.minX && hx <= slab.maxX && hz >= slab.minZ && hz <= slab.maxZ) {
            closest = tSlab;
            bestNx = 0;
            bestNy = 1;
            bestNz = 0;
            bestSurface = 'concrete';
            outHit.hit = true;
          }
        }
      }
    }

    // 3. Check solid building & prop AABBs
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e8;
    const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e8;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e8;

    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (b.minPresetLevel > this.activeLevel) continue;

      const tx1 = (b.minX - ox) * invDx;
      const tx2 = (b.maxX - ox) * invDx;
      const txmin = Math.min(tx1, tx2);
      const txmax = Math.max(tx1, tx2);

      const ty1 = (b.minY - oy) * invDy;
      const ty2 = (b.maxY - oy) * invDy;
      const tymin = Math.min(ty1, ty2);
      const tymax = Math.max(ty1, ty2);

      const tz1 = (b.minZ - oz) * invDz;
      const tz2 = (b.maxZ - oz) * invDz;
      const tzmin = Math.min(tz1, tz2);
      const tzmax = Math.max(tz1, tz2);

      const tmin = Math.max(txmin, tymin, tzmin);
      const tmax = Math.min(txmax, tymax, tzmax);

      if (tmax >= Math.max(0.05, tmin) && tmin > 0.05 && tmin < closest) {
        closest = tmin;
        outHit.hit = true;
        bestSurface = b.surface ?? 'concrete';

        if (tmin === txmin) {
          bestNx = dx > 0 ? -1 : 1;
          bestNy = 0;
          bestNz = 0;
        } else if (tmin === tymin) {
          bestNx = 0;
          bestNy = dy > 0 ? -1 : 1;
          bestNz = 0;
        } else {
          bestNx = 0;
          bestNy = 0;
          bestNz = dz > 0 ? -1 : 1;
        }
      }
    }

    if (outHit.hit) {
      outHit.distance = closest;
      outHit.x = ox + dx * closest;
      outHit.y = oy + dy * closest;
      outHit.z = oz + dz * closest;
      outHit.nx = bestNx;
      outHit.ny = bestNy;
      outHit.nz = bestNz;
      outHit.surface = bestSurface;
    }

    return outHit.hit;
  }
}
