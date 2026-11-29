import * as THREE from 'three';
import { LoadedFoundationAssets } from './AssetLoader';
import { buildMilitaryBuilding, BuildingHandles } from './compound/BuildingBuilder';
import {
  applyCompoundPresetCounts,
  buildCompoundLayout,
  CompoundLayoutHandles,
} from './compound/CompoundLayoutBuilder';
import {
  BumpMaterialBinding,
  createCompoundMaterials,
} from './compound/CompoundMaterials';
import {
  AbandonedFactoryHandles,
  applyAbandonedFactoryPreset,
  buildAbandonedFactoryEnvironment,
} from './factory/AbandonedFactoryBuilder';
import { MissionEnvironmentId } from './mission/types';
import { ResourceManager } from './ResourceManager';
import { GraphicsPreset, GraphicsPresetConfig } from './types';

export interface BuiltSceneHandles {
  environmentId: MissionEnvironmentId;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  interiorFillLight: THREE.PointLight;
  roofGroup: THREE.Group;
  building: BuildingHandles | null;
  compoundLayout: CompoundLayoutHandles | null;
  factoryHandles: AbandonedFactoryHandles | null;
  trackedTextures: THREE.CanvasTexture[];
  pbrMaterials: THREE.MeshStandardMaterial[];
  bumpBindings: BumpMaterialBinding[];
  dispose: (scene: THREE.Scene, resourceManager: ResourceManager) => void;
}

const COMPOUND_SKY_FOG_COLOR = 0xc2ced6;
const FACTORY_SKY_FOG_COLOR = 0xa9b2b5;

function createProceduralDaylightSky(
  resourceManager: ResourceManager,
  environmentId: MissionEnvironmentId
): THREE.CanvasTexture {
  const width = 128;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    if (environmentId === 'abandoned_factory') {
      // Tactical overcast industrial daylight haze
      grad.addColorStop(0.0, '#495d6d');
      grad.addColorStop(0.28, '#6f818d');
      grad.addColorStop(0.47, '#a2acb0');
      grad.addColorStop(0.52, '#b6bab7');
      grad.addColorStop(0.64, '#8a8272');
      grad.addColorStop(1.0, '#4f493e');
    } else {
      grad.addColorStop(0.0, '#366899');
      grad.addColorStop(0.26, '#5f8fb9');
      grad.addColorStop(0.46, '#b2c4d1');
      grad.addColorStop(0.51, '#c8d1d4');
      grad.addColorStop(0.62, '#9c927d');
      grad.addColorStop(1.0, '#5e5342');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle =
      environmentId === 'abandoned_factory'
        ? 'rgba(225, 228, 228, 0.16)'
        : 'rgba(255, 250, 240, 0.14)';
    for (let i = 0; i < 8; i++) {
      const cx = (i * 23) % width;
      const cy = 18 + (i % 4) * 8;
      ctx.fillRect(cx, cy, 24 + (i % 3) * 10, 3);
    }
  }

  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.magFilter = THREE.LinearFilter;
  skyTex.minFilter = THREE.LinearFilter;
  return resourceManager.trackTexture(skyTex);
}

/**
 * Builds the requested mission 3D environment ('compound' for Mission 1,
 * 'abandoned_factory' for Mission 2) while sharing loaded AssetLoader textures
 * and providing full per-environment geometry/material disposal on switch.
 */
export function buildFoundationScene(
  scene: THREE.Scene,
  assets: LoadedFoundationAssets,
  resourceManager: ResourceManager,
  preset: GraphicsPresetConfig,
  environmentId: MissionEnvironmentId = 'compound'
): BuiltSceneHandles {
  const skyTex = createProceduralDaylightSky(resourceManager, environmentId);
  scene.background = skyTex;
  scene.fog = new THREE.Fog(
    environmentId === 'abandoned_factory'
      ? FACTORY_SKY_FOG_COLOR
      : COMPOUND_SKY_FOG_COLOR,
    preset.fogNear,
    preset.fogFar
  );

  const isFactory = environmentId === 'abandoned_factory';

  // 1. Tactical Lighting Rig
  const hemiLight = new THREE.HemisphereLight(
    isFactory ? 0x9bb0be : 0x9bc4eb,
    isFactory ? 0x5c5346 : 0x6b5a44,
    isFactory ? 0.72 : 0.64
  );
  hemiLight.position.set(0, 30, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(
    isFactory ? 0xf5e5cb : 0xfff0d4,
    isFactory ? 2.05 : 2.25
  );
  sunLight.position.set(isFactory ? 26 : 24, 30, isFactory ? 20 : 22);
  sunLight.target.position.set(0, 0, isFactory ? 4 : 2);
  sunLight.castShadow = preset.shadowsEnabled;
  sunLight.shadow.camera.near = 6;
  sunLight.shadow.camera.far = 88;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 28;
  sunLight.shadow.camera.bottom = -28;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.02;
  if (preset.shadowMapSize > 0) {
    sunLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
  }
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(
    isFactory ? 0x7c9eb8 : 0x88b2dc,
    0.54
  );
  rimLight.position.set(-18, 14, -22);
  rimLight.castShadow = false;
  rimLight.visible = preset.maxLights >= 3;
  scene.add(rimLight);

  // Single shadowless interior corridor/hall fill light (active on MEDIUM and HIGH)
  const interiorFillLight = new THREE.PointLight(
    isFactory ? 0xe6e0d2 : 0xfff2dc,
    isFactory ? 2.8 : 2.6,
    isFactory ? 30 : 26,
    1.05
  );
  interiorFillLight.position.set(0, isFactory ? 4.4 : 3.05, isFactory ? -6.0 : -5.0);
  interiorFillLight.castShadow = false;
  interiorFillLight.visible = preset.maxLights >= 3;
  scene.add(interiorFillLight);

  const disposeLightsAndSky = () => {
    if (sunLight.shadow.map) {
      sunLight.shadow.dispose();
      sunLight.shadow.map = null;
    }
    scene.remove(hemiLight, sunLight, sunLight.target, rimLight, interiorFillLight);
    if (scene.background === skyTex) {
      scene.background = null;
    }
    resourceManager.disposeTexture(skyTex);
  };

  if (isFactory) {
    const factoryHandles = buildAbandonedFactoryEnvironment(
      scene,
      assets,
      resourceManager,
      preset
    );
    return {
      environmentId,
      hemiLight,
      sunLight,
      rimLight,
      interiorFillLight,
      roofGroup: factoryHandles.roofGroup,
      building: null,
      compoundLayout: null,
      factoryHandles,
      trackedTextures: [
        assets.exteriorConcreteTexture,
        assets.concreteTrimTexture,
        assets.interiorFloorTexture,
        assets.roofSurfaceTexture,
        assets.asphaltRoadTexture,
        assets.courtyardGroundTexture,
        assets.metalPanelTexture,
        assets.foliageTexture,
      ],
      pbrMaterials: factoryHandles.pbrMaterials,
      bumpBindings: factoryHandles.bumpBindings,
      dispose: (targetScene, rm) => {
        disposeLightsAndSky();
        factoryHandles.dispose(targetScene, rm);
      },
    };
  }

  // Mission 1: Compound Environment (unchanged layout & visuals)
  const materials = createCompoundMaterials(assets, resourceManager, preset);
  const compoundRoot = new THREE.Group();
  compoundRoot.name = 'CompoundEnvironmentRoot';

  const building = buildMilitaryBuilding(materials, resourceManager);
  building.detailGroup.visible = preset.showAccentProps;
  compoundRoot.add(building.rootGroup);

  const compoundLayout = buildCompoundLayout(
    compoundRoot,
    materials,
    resourceManager,
    preset
  );
  scene.add(compoundRoot);

  return {
    environmentId,
    hemiLight,
    sunLight,
    rimLight,
    interiorFillLight,
    roofGroup: building.roofGroup,
    building,
    compoundLayout,
    factoryHandles: null,
    trackedTextures: materials.trackedTextures,
    pbrMaterials: materials.allPbrMaterials,
    bumpBindings: materials.bumpBindings,
    dispose: (targetScene, rm) => {
      disposeLightsAndSky();
      targetScene.remove(compoundRoot);
      const geos = new Set<THREE.BufferGeometry>();
      compoundRoot.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry) {
          geos.add(obj.geometry);
        }
      });
      geos.forEach((g) => rm.disposeGeometry(g));
      for (let i = 0; i < materials.allPbrMaterials.length; i++) {
        rm.disposeMaterial(materials.allPbrMaterials[i]);
      }
    },
  };
}

export function updateBuiltSceneForPreset(
  handles: BuiltSceneHandles,
  preset: GraphicsPresetConfig
): void {
  handles.rimLight.visible = preset.maxLights >= 3;
  handles.interiorFillLight.visible = preset.maxLights >= 3;

  if (handles.factoryHandles) {
    applyAbandonedFactoryPreset(handles.factoryHandles, preset);
    return;
  }

  if (handles.building && handles.compoundLayout) {
    handles.building.detailGroup.visible = preset.showAccentProps;
    const allowBump = preset.id !== GraphicsPreset.LOW;
    for (let i = 0; i < handles.bumpBindings.length; i++) {
      const binding = handles.bumpBindings[i];
      const targetBump = allowBump ? binding.texture : null;
      if (binding.material.bumpMap !== targetBump) {
        binding.material.bumpMap = targetBump;
        binding.material.bumpScale = binding.scale;
      }
    }
    applyCompoundPresetCounts(handles.compoundLayout, preset.id as GraphicsPreset);
  }
}
