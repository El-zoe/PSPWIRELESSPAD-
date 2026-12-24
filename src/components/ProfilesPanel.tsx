import { Check, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { cloneLayout } from '../engine/layout';
import {
  loadActiveProfileId,
  loadGameProfiles,
  saveActiveProfileId,
  saveGameProfiles,
  type GameProfile,
  type PreferredBackend,
} from '../engine/profiles';
import type { ControllerSettings } from '../engine/types';

interface ProfilesPanelProps {
  settings: ControllerSettings;
  onApplyProfile: (profile: GameProfile) => void;
}

export function ProfilesPanel({ settings, onApplyProfile }: ProfilesPanelProps) {
  const [profiles, setProfiles] = useState<GameProfile[]>(() => loadGameProfiles());
  const [activeId, setActiveId] = useState<string>(() => loadActiveProfileId());
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [backendPref, setBackendPref] = useState<PreferredBackend>('virtual-gamepad');

  const handleCreate = () => {
    const cleanName = newName.trim().slice(0, 40);
    if (!cleanName) return;
    const profile: GameProfile = {
      id: `game-${Date.now()}`,
      name: cleanName,
      gameCode: newCode.trim().slice(0, 16),
      backendPreference: backendPref,
      leftLayout: settings.leftLayout,
      useCustomLayout: settings.useCustomLayout,
      customLayout: cloneLayout(settings.customLayout),
      controlOpacity: settings.controlOpacity,
      analogDeadzone: settings.analogDeadzone,
      analogSensitivity: settings.analogSensitivity,
      analogCurve: settings.analogCurve,
      analogSmoothing: settings.analogSmoothing,
      updateRateHz: settings.updateRateHz,
      buttonMappings: {
        UP: 'ArrowUp',
        DOWN: 'ArrowDown',
        LEFT: 'ArrowLeft',
        RIGHT: 'ArrowRight',
        TRIANGLE: 'KeyI',
        CIRCLE: 'KeyL',
        CROSS: 'KeyK',
        SQUARE: 'KeyJ',
        L: 'KeyQ',
        R: 'KeyE',
        START: 'Enter',
        SELECT: 'Space',
      },
      notes: 'Saved from current controller settings.',
    };
    const next = [...profiles, profile];
    setProfiles(next);
    saveGameProfiles(next);
    setActiveId(profile.id);
    saveActiveProfileId(profile.id);
    setNewName('');
    setNewCode('');
  };

  const handleApply = (profile: GameProfile) => {
    setActiveId(profile.id);
    saveActiveProfileId(profile.id);
    onApplyProfile(profile);
  };

  const handleDelete = (id: string) => {
    if (profiles.length <= 1) return;
    const next = profiles.filter((p) => p.id !== id);
    setProfiles(next);
    saveGameProfiles(next);
    if (activeId === id) {
      setActiveId(next[0].id);
      saveActiveProfileId(next[0].id);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#252d3c] bg-[#0e1116] p-3.5 space-y-3">
        <div className="text-xs font-semibold text-[#dce3ef]">
          Save Current Settings as Game Profile
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Game name (e.g. Tekken 6)"
            maxLength={40}
            className="sm:col-span-5 rounded-lg border border-[#2e3545] bg-[#131720] px-3 py-2 text-xs text-[#e8ecf2] placeholder-[#59647a]"
          />
          <input
            type="text"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="ID (optional)"
            maxLength={16}
            className="sm:col-span-3 rounded-lg border border-[#2e3545] bg-[#131720] px-3 py-2 font-mono text-xs text-[#e8ecf2] placeholder-[#59647a]"
          />
          <select
            value={backendPref}
            onChange={(e) =>
              setBackendPref(
                e.target.value === 'keyboard' ? 'keyboard' : 'virtual-gamepad'
              )
            }
            className="sm:col-span-4 rounded-lg border border-[#2e3545] bg-[#131720] px-2.5 py-2 text-xs text-[#e8ecf2]"
          >
            <option value="virtual-gamepad">Prefer: Virtual Gamepad</option>
            <option value="keyboard">Prefer: Keyboard</option>
          </select>
        </div>
        <button
          type="button"
          onClick={handleCreate}
          disabled={!newName.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#2e6fd6] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-45 hover:bg-[#3b7be0] transition cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Save Profile</span>
        </button>
      </div>

      <div className="space-y-2">
        {profiles.map((profile) => {
          const isActive = profile.id === activeId;
          return (
            <div
              key={profile.id}
              className={[
                'flex items-center justify-between gap-3 rounded-xl border p-3',
                isActive
                  ? 'border-[#5fa8ff] bg-[#162336]'
                  : 'border-[#232a37] bg-[#0e1116]',
              ].join(' ')}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#e8ecf2]">
                  <span className="truncate">{profile.name}</span>
                  {profile.gameCode && (
                    <span className="font-mono text-[10px] text-[#8391aa] shrink-0">
                      {profile.gameCode}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[#8a95a8] truncate">
                  {profile.backendPreference} · DZ {Math.round(profile.analogDeadzone * 100)}% · {profile.analogCurve} · {profile.updateRateHz}Hz · {profile.useCustomLayout ? 'Custom layout' : profile.leftLayout}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleApply(profile)}
                  className={[
                    'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition',
                    isActive
                      ? 'bg-[#1b4f41] text-[#8ce7c9]'
                      : 'border border-[#333e52] bg-[#1a202c] text-[#dce3ef] hover:bg-[#242c3c]',
                  ].join(' ')}
                >
                  {isActive && <Check className="h-3.5 w-3.5" />}
                  <span>{isActive ? 'Active' : 'Apply'}</span>
                </button>
                {profiles.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Delete profile ${profile.name}`}
                    onClick={() => handleDelete(profile.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7c879b] hover:bg-[#2a171a] hover:text-[#f5a3aa] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
