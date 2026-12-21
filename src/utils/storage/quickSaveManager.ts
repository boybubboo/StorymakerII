import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameProject } from '../../types/maker';
import {
  projectToZipFilename,
  triggerBlobDownload,
  type ZipProjectExportResult,
} from './makerArchive';

export const QUICK_SAVE_AUTOSAVE_INTERVAL_MS = 5 * 60 * 1000;
const AUTOSAVE_PREF_KEY = 'maker.quickSave.autosaveEnabled.v1';
const HANDLES_DB_NAME = 'maker-quicksave-handles-db';
const HANDLES_DB_VERSION = 1;
const HANDLES_STORE = 'handles';

interface FsWritableStream {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
}

interface FsFileHandle {
  name: string;
  createWritable: () => Promise<FsWritableStream>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

type FsWindow = Window & {
  showSaveFilePicker?: (opts: {
    suggestedName: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FsFileHandle>;
};

export function supportsDirectLocalSave(): boolean {
  if (typeof window === 'undefined') return false;
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  return !inIframe && typeof (window as FsWindow).showSaveFilePicker === 'function';
}

function openHandlesDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(HANDLES_DB_NAME, HANDLES_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(HANDLES_STORE)) {
        db.createObjectStore(HANDLES_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open quick save handle store'));
  });
}

async function getSavedHandle(projectId: string): Promise<FsFileHandle | null> {
  try {
    const db = await openHandlesDB();
    return await new Promise<FsFileHandle | null>((resolve, reject) => {
      const tx = db.transaction(HANDLES_STORE, 'readonly');
      const req = tx.objectStore(HANDLES_STORE).get(projectId);
      req.onsuccess = () => {
        const res = req.result as FsFileHandle | undefined;
        resolve(res && typeof res.createWritable === 'function' ? res : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function putSavedHandle(projectId: string, handle: FsFileHandle): Promise<void> {
  try {
    const db = await openHandlesDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLES_STORE, 'readwrite');
      tx.objectStore(HANDLES_STORE).put(handle, projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Handle persistence is best-effort
  }
}

async function deleteSavedHandle(projectId: string): Promise<void> {
  try {
    const db = await openHandlesDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLES_STORE, 'readwrite');
      tx.objectStore(HANDLES_STORE).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore delete failures
  }
}

function readAutosavePref(): boolean {
  if (typeof localStorage === 'undefined') return true;
  try {
    const raw = localStorage.getItem(AUTOSAVE_PREF_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

function writeAutosavePref(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(AUTOSAVE_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore quota errors
  }
}

async function ensureWritePermission(
  handle: FsFileHandle,
  allowPrompt: boolean
): Promise<boolean> {
  if (typeof handle.queryPermission !== 'function') return true;
  try {
    const status = await handle.queryPermission({ mode: 'readwrite' });
    if (status === 'granted') return true;
    if (!allowPrompt || typeof handle.requestPermission !== 'function') return false;
    const requested = await handle.requestPermission({ mode: 'readwrite' });
    return requested === 'granted';
  } catch {
    return false;
  }
}

async function writeBlobToHandle(handle: FsFileHandle, blob: Blob): Promise<void> {
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export function formatQuickSaveBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatQuickSaveAge(timestampMs: number | null, nowMs = Date.now()): string {
  if (!timestampMs) return 'Not saved to disk yet';
  const diffSec = Math.max(0, Math.round((nowMs - timestampMs) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  return `${diffHr}h ago`;
}

export interface QuickSaveState {
  directSaveSupported: boolean;
  linkedFileName: string | null;
  needsPermission: boolean;
  isSaving: boolean;
  autosaveEnabled: boolean;
  lastSavedAt: number | null;
  lastSavedBytes: number | null;
  lastSavedMode: 'file' | 'download' | 'browser' | null;
  lastError: string | null;
  justSaved: boolean;
  quickSaveNow: () => Promise<void>;
  chooseSaveFile: () => Promise<void>;
  unlinkSaveFile: () => Promise<void>;
  setAutosaveEnabled: (enabled: boolean) => void;
}

export function useQuickSave(params: {
  project: GameProject | null;
  buildFullArchive: (project: GameProject) => Promise<ZipProjectExportResult>;
  flushLocalState: () => void;
}): QuickSaveState {
  const { project, buildFullArchive, flushLocalState } = params;
  const projectId = project?.id ?? null;

  const [directSaveSupported] = useState<boolean>(() => supportsDirectLocalSave());
  const [linkedFileName, setLinkedFileName] = useState<string | null>(null);
  const [needsPermission, setNeedsPermission] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [autosaveEnabled, setAutosaveEnabledState] = useState<boolean>(() => readAutosavePref());
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [lastSavedBytes, setLastSavedBytes] = useState<number | null>(null);
  const [lastSavedMode, setLastSavedMode] = useState<'file' | 'download' | 'browser' | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<boolean>(false);

  const projectRef = useRef<GameProject | null>(project);
  const buildArchiveRef = useRef(buildFullArchive);
  const flushLocalRef = useRef(flushLocalState);
  const handleRef = useRef<FsFileHandle | null>(null);
  const savingLockRef = useRef<boolean>(false);
  const justSavedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  useEffect(() => {
    buildArchiveRef.current = buildFullArchive;
  }, [buildFullArchive]);

  useEffect(() => {
    flushLocalRef.current = flushLocalState;
  }, [flushLocalState]);

  useEffect(() => {
    return () => {
      if (justSavedTimerRef.current !== null) {
        window.clearTimeout(justSavedTimerRef.current);
      }
    };
  }, []);

  const flashSavedIndicator = useCallback(() => {
    setJustSaved(true);
    if (justSavedTimerRef.current !== null) {
      window.clearTimeout(justSavedTimerRef.current);
    }
    justSavedTimerRef.current = window.setTimeout(() => {
      justSavedTimerRef.current = null;
      setJustSaved(false);
    }, 2400);
  }, []);

  // Load any previously chosen local file handle for this project
  useEffect(() => {
    let active = true;
    handleRef.current = null;
    setLinkedFileName(null);
    setNeedsPermission(false);
    setLastError(null);

    if (!projectId || !directSaveSupported) return;
    void (async () => {
      const saved = await getSavedHandle(projectId);
      if (!active || !saved) return;
      handleRef.current = saved;
      setLinkedFileName(saved.name);
      const granted = await ensureWritePermission(saved, false);
      if (active) setNeedsPermission(!granted);
    })();

    return () => {
      active = false;
    };
  }, [projectId, directSaveSupported]);

  const setAutosaveEnabled = useCallback((enabled: boolean) => {
    setAutosaveEnabledState(enabled);
    writeAutosavePref(enabled);
  }, []);

  const pickAndSave = useCallback(async () => {
    const activeProject = projectRef.current;
    if (!activeProject || savingLockRef.current) return;
    const win = window as FsWindow;
    if (!directSaveSupported || typeof win.showSaveFilePicker !== 'function') {
      savingLockRef.current = true;
      setIsSaving(true);
      setLastError(null);
      try {
        flushLocalRef.current();
        const archive = await buildArchiveRef.current(activeProject);
        triggerBlobDownload(archive.blob, archive.filename);
        setLastSavedAt(Date.now());
        setLastSavedBytes(archive.zipBytes);
        setLastSavedMode('download');
        flashSavedIndicator();
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Could not save archive.');
      } finally {
        savingLockRef.current = false;
        setIsSaving(false);
      }
      return;
    }

    let pickedHandle: FsFileHandle;
    try {
      const suggestedName = projectToZipFilename(activeProject.name).replace(
        /\.zip$/i,
        '.storymaker.zip'
      );
      pickedHandle = await win.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description: 'StoryMaker Complete Archive',
            accept: { 'application/zip': ['.zip'] },
          },
        ],
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setLastError('Could not open the save dialog.');
      return;
    }

    savingLockRef.current = true;
    setIsSaving(true);
    setLastError(null);
    try {
      flushLocalRef.current();
      const archive = await buildArchiveRef.current(activeProject);
      await writeBlobToHandle(pickedHandle, archive.blob);
      handleRef.current = pickedHandle;
      setLinkedFileName(pickedHandle.name);
      setNeedsPermission(false);
      await putSavedHandle(activeProject.id, pickedHandle);
      setLastSavedAt(Date.now());
      setLastSavedBytes(archive.zipBytes);
      setLastSavedMode('file');
      flashSavedIndicator();
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Could not write to that file.');
    } finally {
      savingLockRef.current = false;
      setIsSaving(false);
    }
  }, [directSaveSupported, flashSavedIndicator]);

  const runSave = useCallback(
    async (allowPrompt: boolean) => {
      const activeProject = projectRef.current;
      if (!activeProject || savingLockRef.current) return;

      const handle = handleRef.current;
      if (handle && directSaveSupported) {
        const granted = await ensureWritePermission(handle, allowPrompt);
        if (!granted) {
          setNeedsPermission(true);
          if (!allowPrompt) {
            flushLocalRef.current();
            setLastSavedAt(Date.now());
            setLastSavedMode('browser');
          }
          return;
        }
        setNeedsPermission(false);
        savingLockRef.current = true;
        setIsSaving(true);
        setLastError(null);
        try {
          flushLocalRef.current();
          const archive = await buildArchiveRef.current(activeProject);
          await writeBlobToHandle(handle, archive.blob);
          setLastSavedAt(Date.now());
          setLastSavedBytes(archive.zipBytes);
          setLastSavedMode('file');
          flashSavedIndicator();
        } catch (err) {
          setLastError(err instanceof Error ? err.message : 'Failed to overwrite save file.');
        } finally {
          savingLockRef.current = false;
          setIsSaving(false);
        }
        return;
      }

      if (allowPrompt) {
        await pickAndSave();
      } else {
        // Silent background 5-minute tick without a linked local file yet:
        // flush browser storage so work is still protected.
        flushLocalRef.current();
        setLastSavedAt(Date.now());
        setLastSavedMode('browser');
      }
    },
    [directSaveSupported, flashSavedIndicator, pickAndSave]
  );

  const quickSaveNow = useCallback(async () => {
    await runSave(true);
  }, [runSave]);

  const unlinkSaveFile = useCallback(async () => {
    const activeProject = projectRef.current;
    handleRef.current = null;
    setLinkedFileName(null);
    setNeedsPermission(false);
    if (activeProject) {
      await deleteSavedHandle(activeProject.id);
    }
  }, []);

  // 5-minute autosave loop
  useEffect(() => {
    if (!projectId || !autosaveEnabled) return;
    const intervalId = window.setInterval(() => {
      void runSave(false);
    }, QUICK_SAVE_AUTOSAVE_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [projectId, autosaveEnabled, runSave]);

  return {
    directSaveSupported,
    linkedFileName,
    needsPermission,
    isSaving,
    autosaveEnabled,
    lastSavedAt,
    lastSavedBytes,
    lastSavedMode,
    lastError,
    justSaved,
    quickSaveNow,
    chooseSaveFile: pickAndSave,
    unlinkSaveFile,
    setAutosaveEnabled,
  };
}
