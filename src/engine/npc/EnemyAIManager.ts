import * as THREE from 'three';
import { WeaponAudioSystem } from '../audio/WeaponAudioSystem';
import { MissionEnvironmentId } from '../mission/types';
import { CollisionWorld } from '../player/CollisionWorld';
import { GraphicsPreset, GraphicsPresetConfig } from '../types';
import { DamageSystem } from '../weapon/DamageSystem';
import { DamageableTarget } from '../weapon/types';
import { CoverPointSystem } from './CoverPointSystem';
import { EnemyAIController } from './EnemyAIController';
import { EnemyDetectionSystem } from './EnemyDetectionSystem';
import {
  COMPOUND_COVER_TEMPLATES,
  DEFAULT_ENEMY_SPAWNS,
  FACTORY_COVER_TEMPLATES,
  MAX_ACTIVE_ENEMIES,
  NPC_PRESET_TUNING,
} from './NPCConfig';
import { SharedNPCRigLibrary } from './NPCModelBuilder';
import { EnemySpawnConfig } from './types';

/**
 * Centralized Enemy AI coordinator capped at MAX_ACTIVE_ENEMIES (3-4 units).
 * Staggers per-enemy visibility/AI updates, shares one geometry/material library,
 * registers enemies with the player's DamageSystem, and freezes cleanly on pause.
 */
export class EnemyAIManager {
  private readonly scene: THREE.Scene;
  private readonly enemies: EnemyAIController[] = [];
  private readonly coverSystem: CoverPointSystem;
  private readonly detectionSystem = new EnemyDetectionSystem();
  private readonly damageSystem: DamageSystem;
  private activePreset: GraphicsPreset;

  constructor(
    scene: THREE.Scene,
    rigLibrary: SharedNPCRigLibrary,
    damageSystem: DamageSystem,
    preset: GraphicsPresetConfig,
    spawns: readonly EnemySpawnConfig[] = DEFAULT_ENEMY_SPAWNS,
    environmentId: MissionEnvironmentId = 'compound'
  ) {
    this.scene = scene;
    this.damageSystem = damageSystem;
    this.activePreset = preset.id;
    this.coverSystem = new CoverPointSystem(
      environmentId === 'abandoned_factory'
        ? FACTORY_COVER_TEMPLATES
        : COMPOUND_COVER_TEMPLATES
    );

    const count = Math.min(spawns.length, MAX_ACTIVE_ENEMIES);
    for (let i = 0; i < count; i++) {
      const cfg = spawns[i];
      const rig = rigLibrary.buildEnemySoldierRig(cfg.id, preset);
      scene.add(rig.root);

      const staggerOffset = (i / Math.max(1, count)) * 0.14;
      const controller = new EnemyAIController(
        cfg,
        rig,
        this.coverSystem,
        this.detectionSystem,
        staggerOffset
      );
      this.enemies.push(controller);
      this.damageSystem.registerTarget(controller.damageTarget);
    }
  }

  public applyPreset(preset: GraphicsPreset): void {
    this.activePreset = preset;
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].applyPreset(preset);
    }
  }

  public resetAll(): void {
    this.coverSystem.releaseAll();
    const count = Math.max(1, this.enemies.length);
    for (let i = 0; i < this.enemies.length; i++) {
      const staggerOffset = (i / count) * 0.14;
      this.enemies[i].reset(staggerOffset);
    }
  }

  public setAllVisible(visible: boolean): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].rig.root.visible = visible;
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerChestYOffset: number,
    playerTarget: DamageableTarget | null,
    playerAlive: boolean,
    collisionWorld: CollisionWorld,
    audioSystem: WeaponAudioSystem
  ): void {
    const tuning = NPC_PRESET_TUNING[this.activePreset];
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].update(
        dt,
        tuning,
        playerPos,
        playerChestYOffset,
        playerTarget,
        playerAlive,
        collisionWorld,
        audioSystem
      );
    }
  }

  public getAliveCount(): number {
    let alive = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (!this.enemies[i].isDead()) alive++;
    }
    return alive;
  }

  public getTotalCount(): number {
    return this.enemies.length;
  }

  public getRescueThreatCounts(): { neutralized: number; total: number } {
    let taggedTotal = 0;
    let taggedNeutralized = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.config.isRescueThreat) {
        taggedTotal++;
        if (e.isDead()) taggedNeutralized++;
      }
    }
    if (taggedTotal > 0) {
      return { neutralized: taggedNeutralized, total: taggedTotal };
    }
    const total = this.enemies.length;
    return { neutralized: Math.max(0, total - this.getAliveCount()), total };
  }

  public alertAllToPosition(x: number, y: number, z: number): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.enemies[i].alertToPosition(x, y, z);
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      this.damageSystem.unregisterTarget(enemy.damageTarget.id);
      this.scene.remove(enemy.rig.root);
      enemy.rig.disposeRig?.();
    }
    this.coverSystem.releaseAll();
    this.enemies.length = 0;
  }
}
