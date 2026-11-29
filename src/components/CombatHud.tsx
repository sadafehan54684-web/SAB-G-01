import React, { useEffect, useRef } from 'react';
import { Hand } from 'lucide-react';
import { GameEngine } from '../engine/GameEngine';
import { NpcHudSnapshot } from '../engine/npc/types';
import { FireMode, WeaponHudSnapshot } from '../engine/weapon/types';

interface CombatHudProps {
  visible: boolean;
  engine: GameEngine | null;
}

/**
 * Zero-rerender tactical combat HUD & dynamic crosshair.
 * Subscribes directly to GameEngine weapon telemetry and updates DOM refs
 * in place so continuous firing and camera motion cause zero React re-renders.
 */
export const CombatHud: React.FC<CombatHudProps> = ({ visible, engine }) => {
  const topTickRef = useRef<HTMLDivElement | null>(null);
  const bottomTickRef = useRef<HTMLDivElement | null>(null);
  const leftTickRef = useRef<HTMLDivElement | null>(null);
  const rightTickRef = useRef<HTMLDivElement | null>(null);
  const reticleWrapRef = useRef<HTMLDivElement | null>(null);
  const hipfireTicksRef = useRef<HTMLDivElement | null>(null);
  const scopeOverlayRef = useRef<HTMLDivElement | null>(null);
  const hitMarkerRef = useRef<HTMLDivElement | null>(null);
  const reticleReloadWrapRef = useRef<HTMLDivElement | null>(null);
  const reticleReloadFillRef = useRef<HTMLDivElement | null>(null);

  const weaponNameRef = useRef<HTMLSpanElement | null>(null);
  const fireModeRef = useRef<HTMLButtonElement | null>(null);
  const magCountRef = useRef<HTMLSpanElement | null>(null);
  const reserveCountRef = useRef<HTMLSpanElement | null>(null);
  const badgeReloadBarRef = useRef<HTMLDivElement | null>(null);

  const hurtOverlayRef = useRef<HTMLDivElement | null>(null);
  const hpFillRef = useRef<HTMLDivElement | null>(null);
  const hpTextRef = useRef<HTMLSpanElement | null>(null);
  const interactBtnRef = useRef<HTMLButtonElement | null>(null);
  const interactLabelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!visible || !engine) return;

    let prevAmmo = -1;
    let prevReserve = -1;
    let prevAiming = false;
    let prevScopeAlpha = -1;
    let prevMode = '';

    const applyHud = (hud: WeaponHudSnapshot): void => {
      // 1. Dynamic Reticle Spread (direct transform, zero allocations/re-renders)
      const px = Math.round(6 + hud.crosshairSpread * 16);
      if (topTickRef.current) topTickRef.current.style.transform = `translate3d(-50%, ${-px}px, 0)`;
      if (bottomTickRef.current) bottomTickRef.current.style.transform = `translate3d(-50%, ${px}px, 0)`;
      if (leftTickRef.current) leftTickRef.current.style.transform = `translate3d(${-px}px, -50%, 0)`;
      if (rightTickRef.current) rightTickRef.current.style.transform = `translate3d(${px}px, -50%, 0)`;

      if (reticleWrapRef.current && hud.isAiming !== prevAiming) {
        prevAiming = hud.isAiming;
        reticleWrapRef.current.style.opacity = hud.isAiming ? '0.96' : '0.78';
      }

      if (hipfireTicksRef.current) {
        hipfireTicksRef.current.style.opacity = String(Math.max(0, 1 - hud.scopeAlpha));
      }

      if (scopeOverlayRef.current && Math.abs(hud.scopeAlpha - prevScopeAlpha) > 0.001) {
        prevScopeAlpha = hud.scopeAlpha;
        scopeOverlayRef.current.style.opacity = String(hud.scopeAlpha);
      }

      if (hitMarkerRef.current) {
        hitMarkerRef.current.style.opacity = String(hud.hitConfirmAlpha);
      }

      if (reticleReloadWrapRef.current && reticleReloadFillRef.current) {
        reticleReloadWrapRef.current.style.opacity = hud.isReloading ? '1' : '0';
        if (hud.isReloading) {
          reticleReloadFillRef.current.style.transform = `scaleX(${hud.reloadProgress})`;
        }
      }

      // 2. Ammunition & Status Readout
      if (weaponNameRef.current && weaponNameRef.current.textContent !== hud.weaponName) {
        weaponNameRef.current.textContent = hud.weaponName;
      }

      if (fireModeRef.current && prevMode !== hud.fireMode) {
        prevMode = hud.fireMode;
        fireModeRef.current.textContent = hud.fireMode === FireMode.AUTO ? 'AUTO' : 'SEMI';
      }

      if (magCountRef.current && prevAmmo !== hud.ammoInMag) {
        prevAmmo = hud.ammoInMag;
        magCountRef.current.textContent = String(hud.ammoInMag);
        if (hud.ammoInMag === 0) {
          magCountRef.current.className = 'font-mono text-base font-bold tabular-nums text-red-400 sm:text-lg';
        } else if (hud.ammoInMag <= 8) {
          magCountRef.current.className = 'font-mono text-base font-bold tabular-nums text-amber-400 sm:text-lg';
        } else {
          magCountRef.current.className = 'font-mono text-base font-bold tabular-nums text-white sm:text-lg';
        }
      }

      if (reserveCountRef.current && prevReserve !== hud.reserveAmmo) {
        prevReserve = hud.reserveAmmo;
        reserveCountRef.current.textContent = `/ ${hud.reserveAmmo}`;
      }

      if (badgeReloadBarRef.current) {
        badgeReloadBarRef.current.style.opacity = hud.isReloading ? '1' : '0';
        badgeReloadBarRef.current.style.transform = `scaleX(${hud.isReloading ? hud.reloadProgress : 0})`;
      }
    };

    const unsubWeapon = engine.subscribeWeaponHud(applyHud);

    let prevHp = -1;
    let prevHurt = -1;
    let prevPromptVis: boolean | null = null;
    let prevPromptLabel = '';

    const applyNpcHud = (npc: NpcHudSnapshot): void => {
      if (hurtOverlayRef.current && Math.abs(npc.playerHurtAlpha - prevHurt) > 0.005) {
        prevHurt = npc.playerHurtAlpha;
        hurtOverlayRef.current.style.opacity = String(npc.playerHurtAlpha * 0.65);
      }

      if (npc.playerHp !== prevHp) {
        prevHp = npc.playerHp;
        const pct = Math.max(0, Math.min(1, npc.playerHp / Math.max(1, npc.playerMaxHp)));
        if (hpFillRef.current) {
          hpFillRef.current.style.transform = `scaleX(${pct})`;
          hpFillRef.current.className =
            pct <= 0.3
              ? 'h-full w-full origin-left bg-red-500 transition-colors'
              : pct <= 0.6
                ? 'h-full w-full origin-left bg-amber-400 transition-colors'
                : 'h-full w-full origin-left bg-emerald-400 transition-colors';
        }
        if (hpTextRef.current) {
          hpTextRef.current.textContent = npc.playerDowned
            ? 'DOWNED'
            : `${Math.ceil(npc.playerHp)} HP`;
        }
      }

      if (interactBtnRef.current) {
        if (npc.hostagePromptVisible !== prevPromptVis) {
          prevPromptVis = npc.hostagePromptVisible;
          interactBtnRef.current.style.opacity = npc.hostagePromptVisible ? '1' : '0';
          interactBtnRef.current.style.pointerEvents = npc.hostagePromptVisible ? 'auto' : 'none';
        }
        if (interactLabelRef.current && npc.hostagePromptAction !== prevPromptLabel) {
          prevPromptLabel = npc.hostagePromptAction;
          interactLabelRef.current.textContent = npc.hostagePromptAction;
        }
      }
    };

    const unsubNpc = engine.subscribeNpcHud(applyNpcHud);

    return () => {
      unsubWeapon();
      unsubNpc();
    };
  }, [visible, engine]);

  if (!visible) {
    return null;
  }

  return (
    <>
      {/* Tactical Optical Scope View Overlay (driven by hud.scopeAlpha, zero re-renders) */}
      <div
        ref={scopeOverlayRef}
        aria-hidden="true"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at center, rgba(16, 40, 38, 0.04) 0%, rgba(10, 20, 22, 0.14) 30%, rgba(4, 7, 10, 0.96) 36%, rgba(2, 4, 6, 0.99) 100%)',
        }}
        className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center"
      >
        {/* Inner circular optical scope bezel & precision illuminated BDC reticle */}
        <div className="relative flex h-[min(66vh,66vw)] w-[min(66vh,66vw)] items-center justify-center rounded-full border-[3px] border-slate-900/95 shadow-[inset_0_0_28px_rgba(0,0,0,0.85)]">
          {/* Horizontal & Vertical stadia hairlines */}
          <div className="absolute inset-x-3 top-1/2 h-[1.5px] -translate-y-1/2 bg-black/75" />
          <div className="absolute inset-y-3 left-1/2 w-[1.5px] -translate-x-1/2 bg-black/75" />

          {/* Mil-dot / BDC range ticks */}
          <div className="absolute top-1/2 left-[24%] h-2.5 w-[1.5px] -translate-y-1/2 bg-black/80" />
          <div className="absolute top-1/2 left-[34%] h-2 w-[1.5px] -translate-y-1/2 bg-black/80" />
          <div className="absolute top-1/2 right-[34%] h-2 w-[1.5px] -translate-y-1/2 bg-black/80" />
          <div className="absolute top-1/2 right-[24%] h-2.5 w-[1.5px] -translate-y-1/2 bg-black/80" />
          <div className="absolute top-[24%] left-1/2 h-[1.5px] w-2.5 -translate-x-1/2 bg-black/80" />
          <div className="absolute top-[34%] left-1/2 h-[1.5px] w-2 -translate-x-1/2 bg-black/80" />
          <div className="absolute bottom-[36%] left-1/2 h-[1.5px] w-3 -translate-x-1/2 bg-black/85" />
          <div className="absolute bottom-[28%] left-1/2 h-[1.5px] w-4 -translate-x-1/2 bg-black/85" />
          <div className="absolute bottom-[20%] left-1/2 h-[1.5px] w-5 -translate-x-1/2 bg-black/85" />

          {/* Illuminated center tactical ring & aiming dot */}
          <div className="relative flex h-6 w-6 items-center justify-center rounded-full border border-emerald-400/75 shadow-[0_0_8px_rgba(52,211,153,0.45)]">
            <div className="h-1.5 w-1.5 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.9)]" />
          </div>

          {/* Scope magnification label */}
          <span className="absolute bottom-5 font-mono text-[10px] font-semibold tracking-widest text-emerald-300/80">
            2.0× OPTIC
          </span>
        </div>
      </div>

      {/* Center Dynamic Reticle */}
      <div
        ref={reticleWrapRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center"
      >
        <div className="relative h-0 w-0">
          {/* Hipfire / Iron-Sight Ticks (fade out when inside tactical scope) */}
          <div ref={hipfireTicksRef}>
            {/* Center dot */}
            <div className="absolute top-0 left-0 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
            {/* 4 Spread ticks */}
            <div
              ref={topTickRef}
              className="absolute top-0 left-0 h-2.5 w-[2px] -translate-y-full bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.85)]"
            />
            <div
              ref={bottomTickRef}
              className="absolute top-0 left-0 h-2.5 w-[2px] bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.85)]"
            />
            <div
              ref={leftTickRef}
              className="absolute top-0 left-0 h-[2px] w-2.5 -translate-x-full bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.85)]"
            />
            <div
              ref={rightTickRef}
              className="absolute top-0 left-0 h-[2px] w-2.5 bg-white/85 shadow-[0_0_2px_rgba(0,0,0,0.85)]"
            />
          </div>

          {/* Hit confirmation markers */}
          <div
            ref={hitMarkerRef}
            style={{ opacity: 0 }}
            className="absolute top-0 left-0 h-5 w-5 -translate-x-1/2 -translate-y-1/2"
          >
            <div className="absolute top-0.5 left-0.5 h-1.5 w-[2px] -rotate-45 bg-amber-400" />
            <div className="absolute top-0.5 right-0.5 h-1.5 w-[2px] rotate-45 bg-amber-400" />
            <div className="absolute bottom-0.5 left-0.5 h-1.5 w-[2px] rotate-45 bg-amber-400" />
            <div className="absolute right-0.5 bottom-0.5 h-1.5 w-[2px] -rotate-45 bg-amber-400" />
          </div>

          {/* Reload progress bar under crosshair */}
          <div
            ref={reticleReloadWrapRef}
            style={{ opacity: 0 }}
            className="absolute top-7 left-0 h-1 w-14 -translate-x-1/2 overflow-hidden rounded-full bg-slate-900/80"
          >
            <div
              ref={reticleReloadFillRef}
              className="h-full w-full origin-left bg-amber-400"
            />
          </div>
        </div>
      </div>

      {/* Compact Weapon, Ammunition & Health Readout (Safe-area Top-Left) */}
      <aside
        aria-label="Weapon and health status"
        className="pointer-events-auto fixed top-[max(0.5rem,env(safe-area-inset-top))] left-[max(0.5rem,env(safe-area-inset-left))] z-20 w-[120px] rounded-md border border-slate-700/80 bg-[#10151c]/88 px-2 py-1.5 text-slate-200 sm:w-[144px] sm:px-2.5 sm:py-2"
      >
        <div className="flex items-center justify-between gap-1.5">
          <span ref={weaponNameRef} className="truncate text-[11px] font-semibold tracking-wide text-slate-100">
            VX-4
          </span>
          <button
            ref={fireModeRef}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => engine?.inputManager.triggerFireModeToggle()}
            title="Toggle fire mode (B)"
            className="shrink-0 rounded border border-slate-600/80 bg-slate-800/80 px-1 py-0.5 font-mono text-[9px] font-semibold text-amber-300 hover:bg-slate-700"
          >
            AUTO
          </button>
        </div>

        <div className="mt-0.5 flex items-baseline gap-1">
          <span ref={magCountRef} className="font-mono text-base font-bold tabular-nums text-white sm:text-lg">
            30
          </span>
          <span ref={reserveCountRef} className="font-mono text-[11px] tabular-nums text-slate-400">
            / 120
          </span>
        </div>

        <div className="mt-1 h-0.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            ref={badgeReloadBarRef}
            style={{ opacity: 0, transform: 'scaleX(0)' }}
            className="h-full w-full origin-left bg-amber-400"
          />
        </div>

        <div className="mt-1.5 border-t border-slate-700/70 pt-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold tracking-wider text-slate-400">HP</span>
            <span ref={hpTextRef} className="font-mono font-bold tabular-nums text-emerald-300">
              100 HP
            </span>
          </div>
          <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              ref={hpFillRef}
              style={{ transform: 'scaleX(1)' }}
              className="h-full w-full origin-left bg-emerald-400"
            />
          </div>
        </div>
      </aside>

      {/* Incoming Damage Edge Flash (zero re-renders) */}
      <div
        ref={hurtOverlayRef}
        aria-hidden="true"
        style={{
          opacity: 0,
          background:
            'radial-gradient(circle at center, rgba(0,0,0,0) 56%, rgba(220,38,38,0.55) 100%)',
        }}
        className="pointer-events-none fixed inset-0 z-10"
      />

      {/* Context-Sensitive Hostage Interaction Prompt (Desktop E key & Touch button) */}
      <button
        ref={interactBtnRef}
        type="button"
        onPointerDown={(e) => {
          e.stopPropagation();
          engine?.inputManager.triggerInteract();
        }}
        style={{ opacity: 0, pointerEvents: 'none' }}
        className="fixed top-[62%] left-1/2 z-20 flex max-w-[calc(100vw-env(safe-area-inset-left)-env(safe-area-inset-right)-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg border border-emerald-400/70 bg-[#101820]/92 px-3.5 py-2 text-xs font-semibold text-emerald-100 shadow-lg active:bg-emerald-700/60"
      >
        <Hand className="h-4 w-4 shrink-0 text-emerald-300" />
        <span className="rounded bg-emerald-950/90 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
          E
        </span>
        <span ref={interactLabelRef} className="truncate">Rescue / Follow</span>
      </button>
    </>
  );
};
