import React, { useEffect, useState } from 'react';
import { Check, Lock, X } from 'lucide-react';
import {
  BUILDING_STYLE_LOCK_PRESETS,
  type AiBuildingStyleLock,
  type LockedWindowStyle,
  type WeatheringMoodId,
} from '../../ai/buildingStyleLock';
import { BUILDING_MATERIALS } from '../../three/architecture/buildingBlocks';

export interface BuildingStylePickerDrawerProps {
  open: boolean;
  initialLock: AiBuildingStyleLock | null;
  onClose: () => void;
  onLockAndSendToAi: (lock: AiBuildingStyleLock) => void;
}

const WINDOW_STYLE_OPTIONS: { id: LockedWindowStyle; label: string }[] = [
  { id: 'archedWindowWall', label: 'Arched' },
  { id: 'shutteredWindowWall', label: 'Shuttered' },
  { id: 'pictureBayWindowWall', label: 'Bay' },
  { id: 'roundWindowWall', label: 'Round' },
];

const WEATHERING_OPTIONS: { id: WeatheringMoodId; label: string; weathering: number; mossiness: number }[] = [
  { id: 'fresh', label: 'Fresh', weathering: 0.2, mossiness: 0.08 },
  { id: 'livedIn', label: 'Lived-In', weathering: 0.52, mossiness: 0.42 },
  { id: 'ancient', label: 'Ancient', weathering: 0.82, mossiness: 0.72 },
];

export const BuildingStylePickerDrawer: React.FC<BuildingStylePickerDrawerProps> = ({
  open,
  initialLock,
  onClose,
  onLockAndSendToAi,
}) => {
  const [draft, setDraft] = useState<AiBuildingStyleLock>(
    () => initialLock ?? { ...BUILDING_STYLE_LOCK_PRESETS[1].lock }
  );

  useEffect(() => {
    if (open) {
      setDraft(initialLock ? { ...initialLock } : { ...BUILDING_STYLE_LOCK_PRESETS[1].lock });
    }
  }, [open, initialLock]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-[#F1F7EF] dark:bg-[#112018] border-l-2 border-[#365B43] text-slate-900 dark:text-[#F4EFE4] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b-2 border-[#365B43] bg-[#E3EEE0] dark:bg-[#0C1811]">
          <div className="flex items-center gap-2">
            <Lock size={15} className="text-[#D99B26] dark:text-[#F3C454]" />
            <span className="text-sm font-black uppercase tracking-wider">
              Building Style Lock
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close building style drawer"
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto maker-scroll p-4 space-y-4">
          <div className="space-y-1.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
              Quick Presets
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {BUILDING_STYLE_LOCK_PRESETS.map((preset) => {
                const active = draft.presetName === preset.lock.presetName;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setDraft({ ...preset.lock })}
                    className={`px-3 py-2 rounded-xl border-2 text-left text-xs font-extrabold flex items-center justify-between transition-colors ${
                      active
                        ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                        : 'bg-[#D1E2CE] dark:bg-[#17291E] border-[#365B43] hover:border-[#F3C454]'
                    }`}
                  >
                    <span>{preset.label}</span>
                    {active && <Check size={14} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#9CB8A5]">
                Wall Material
              </span>
              <select
                value={draft.wallMaterial}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    presetName: undefined,
                    wallMaterial: e.target.value as AiBuildingStyleLock['wallMaterial'],
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0C1811] border-2 border-[#365B43] text-xs font-bold"
              >
                {BUILDING_MATERIALS.map((mat) => (
                  <option key={mat.id} value={mat.id}>
                    {mat.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#9CB8A5]">
                Roof Material
              </span>
              <select
                value={draft.roofMaterial}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    presetName: undefined,
                    roofMaterial: e.target.value as AiBuildingStyleLock['roofMaterial'],
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0C1811] border-2 border-[#365B43] text-xs font-bold"
              >
                {BUILDING_MATERIALS.map((mat) => (
                  <option key={mat.id} value={mat.id}>
                    {mat.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#9CB8A5]">
                Foundation Material
              </span>
              <select
                value={draft.foundationMaterial}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    presetName: undefined,
                    foundationMaterial: e.target.value as AiBuildingStyleLock['foundationMaterial'],
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0C1811] border-2 border-[#365B43] text-xs font-bold"
              >
                {BUILDING_MATERIALS.map((mat) => (
                  <option key={mat.id} value={mat.id}>
                    {mat.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#9CB8A5]">
              Door Style
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(['arched', 'hobbit'] as const).map((door) => (
                <button
                  key={door}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, presetName: undefined, doorStyle: door }))}
                  className={`py-2 rounded-xl border-2 text-xs font-extrabold capitalize ${
                    draft.doorStyle === door
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#17291E] border-[#365B43]'
                  }`}
                >
                  {door}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#9CB8A5]">
              Window Style
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {WINDOW_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, presetName: undefined, windowStyle: opt.id }))}
                  className={`py-2 rounded-xl border-2 text-xs font-extrabold ${
                    draft.windowStyle === opt.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#17291E] border-[#365B43]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#9CB8A5]">
              Weathering &amp; Moss
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {WEATHERING_OPTIONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      presetName: undefined,
                      weatheringMood: w.id,
                      weathering: w.weathering,
                      mossiness: w.mossiness,
                    }))
                  }
                  className={`py-2 rounded-xl border-2 text-xs font-extrabold ${
                    draft.weatheringMood === w.id
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#D1E2CE] dark:bg-[#17291E] border-[#365B43]'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="shrink-0 p-4 border-t-2 border-[#365B43] bg-[#E3EEE0] dark:bg-[#0C1811] flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#17291E] text-xs font-black uppercase"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onLockAndSendToAi(draft)}
            className="flex-1 py-2.5 rounded-xl border-2 border-[#2F503B] bg-[#F3C454] hover:bg-[#F7D174] text-[#171C18] text-xs font-black uppercase"
          >
            Lock &amp; Apply
          </button>
        </div>
      </div>
    </div>
  );
};
