import React, { useState } from 'react';
import { FolderOpen, Plus, Save, Trash2, X } from 'lucide-react';
import type { SavedProjectSlot } from '../../engine';

interface ProjectsModalProps {
  open: boolean;
  slots: SavedProjectSlot[];
  activeProjectName: string;
  onClose: () => void;
  onSaveAs: (name: string) => void;
  onLoad: (slot: SavedProjectSlot) => void;
  onDelete: (slotId: string) => void;
  onNewScene: () => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  slots,
  activeProjectName,
  onClose,
  onSaveAs,
  onLoad,
  onDelete,
  onNewScene,
}) => {
  const [nameInput, setNameInput] = useState(activeProjectName);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim() || 'Untitled Project';
    onSaveAs(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#081018]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Local Project Slots"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#111d27] border border-white/15 p-5 text-[#eef4f9] shadow-2xl">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <h2 className="font-display font-bold text-lg text-[#eef4f9]">Local Projects</h2>
            <p className="text-xs text-[#9eb6cb] mt-0.5">
              Saved directly in your browser with automatic Edit-mode snapshots.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Projects"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Project name..."
            className="flex-1 rounded-lg bg-[#0c1620] border border-white/15 px-3 py-2 text-xs text-[#eef4f9] focus:outline-none focus:border-[#5ec4f2]"
          />
          <button
            type="submit"
            className="h-9 px-3 rounded-lg bg-[#e88d2a] hover:bg-[#f29f3f] text-[#111d27] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save Slot
          </button>
          <button
            type="button"
            onClick={onNewScene}
            className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </form>

        <div className="mt-4 max-h-64 overflow-y-auto space-y-2 pr-1">
          {slots.length === 0 ? (
            <div className="rounded-lg bg-[#0c1620] border border-white/10 p-4 text-center text-xs text-[#9eb6cb]">
              No saved slots yet. Enter a name above and save your current scene.
            </div>
          ) : (
            slots.map((slot) => {
              const dt = new Date(slot.updatedAt);
              const stamp = Number.isNaN(dt.getTime())
                ? ''
                : dt.toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
              const entityCount = slot.snapshot?.scene?.entities?.length ?? 0;
              return (
                <div
                  key={slot.id}
                  className="rounded-lg bg-[#0c1620] border border-white/10 hover:border-white/25 px-3 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#eef4f9] truncate">
                      {slot.name}
                      {slot.isAutosave && (
                        <span className="ml-2 text-[10px] font-mono-num uppercase text-[#5ec4f2]">
                          Auto
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono-num text-[#9eb6cb]">
                      {entityCount} entities · {stamp}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoad(slot)}
                      className="h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(slot.id)}
                      aria-label={`Delete ${slot.name}`}
                      className="w-7 h-7 rounded-md bg-white/5 hover:bg-white/15 text-[#9eb6cb] hover:text-[#eef4f9] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
