import { useEffect, useRef, useState, useCallback } from 'react';
import type { TradeIdeaFormData } from '../../types/trade';
import { saveDraftToServer, fetchDraftFromServer, deleteDraftFromServer } from '../../api/drafts';
import { generateUUID } from '../../utils/helpers';

const LEGACY_LOCAL_STORAGE_KEY = 'trading_v2_active_draft_v2';
const getLocalStorageKey = (id: string) => `trading_v2_draft_${id}`;

interface StoredDraftWrapper {
  timestamp: number;
  data: TradeIdeaFormData;
}

export function useDraftAutosave(draftId: string, initialData: TradeIdeaFormData) {
  const isEditMode = draftId.startsWith('draft-edit-');

  const [data, setData] = useState<TradeIdeaFormData>(() => {
    // When editing an existing trade, do NOT initialize from stale LocalStorage; let DB be source of truth
    if (isEditMode) {
      return initialData;
    }

    // Initial quick read from LocalStorage for this specific draft
    try {
      const storageKey = getLocalStorageKey(draftId);
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const wrapper: StoredDraftWrapper = JSON.parse(raw);
        if (wrapper?.data && (wrapper.data.instrument || wrapper.data.blocks?.length > 0)) {
          return { ...initialData, ...wrapper.data, draft_id: draftId };
        }
      }
    } catch {
      // fallback
    }
    return initialData;
  });

  const [serverConfirmedAt, setServerConfirmedAt] = useState<Date | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const isSyncingRef = useRef<boolean>(false);
  const lastSyncedVersionRef = useRef<string>('');
  const dataRef = useRef(data);
  dataRef.current = data;

  // On mount or when draftId changes: check server draft and arbitrate timestamps
  useEffect(() => {
    // In edit mode for existing trade, DO NOT overwrite real DB trade with server draft!
    if (isEditMode) return;

    let isMounted = true;
    const storageKey = getLocalStorageKey(draftId);

    // Clean up legacy unscoped key if present
    try {
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    } catch {}

    async function arbitrateDraft() {
      try {
        const serverDraft = await fetchDraftFromServer(draftId);
        if (!serverDraft || !isMounted) return;

        const serverTime = new Date(serverDraft.updated_at).getTime();
        let localTime = 0;
        try {
          const raw = localStorage.getItem(storageKey);
          if (raw) {
            const wrapper: StoredDraftWrapper = JSON.parse(raw);
            localTime = wrapper.timestamp || 0;
          }
        } catch {}

        // If server draft is newer than local, load server draft!
        if (serverTime > localTime && serverDraft.payload) {
          setData((prev) => ({
            ...prev,
            ...serverDraft.payload,
            draft_id: draftId,
          }));
          setServerConfirmedAt(new Date(serverDraft.updated_at));
        }
      } catch (err) {
        console.warn('Initial server draft fetch error:', err);
      }
    }
    arbitrateDraft();
    return () => { isMounted = false; };
  }, [draftId, isEditMode]);

  const isClearedRef = useRef<boolean>(false);

  // Save to LocalStorage on change with timestamp (300ms debounce)
  useEffect(() => {
    if (isClearedRef.current) {
      isClearedRef.current = false;
      return;
    }

    // Do not persist completely empty drafts to LocalStorage
    if (
      !data.instrument.trim() &&
      (!data.blocks || data.blocks.every((b) => !b.content.trim() && (!b.attachment_ids || b.attachment_ids.length === 0)))
    ) {
      return;
    }

    const storageKey = getLocalStorageKey(draftId);
    const timer = setTimeout(() => {
      const wrapper: StoredDraftWrapper = {
        timestamp: Date.now(),
        data,
      };
      localStorage.setItem(storageKey, JSON.stringify(wrapper));
    }, 300);

    return () => clearTimeout(timer);
  }, [data, draftId]);

  // Sync to server draft with race condition / duplicate guard
  const syncToServer = useCallback(async () => {
    if (isSyncingRef.current || isClearedRef.current) return; // Prevent parallel requests

    const current = dataRef.current;
    if (!current.instrument && current.blocks.length === 0) return;

    const currentVersionStr = JSON.stringify({
      inst: current.instrument,
      exec: current.executions,
      blocks: current.blocks.map(b => ({ c: b.content, a: b.attachment_ids })),
    });

    if (currentVersionStr === lastSyncedVersionRef.current) {
      return; // No changes since last successful server save
    }

    try {
      isSyncingRef.current = true;
      setIsSyncing(true);
      const allAttIds = current.blocks.flatMap((b) => b.attachment_ids);
      const response = await saveDraftToServer(draftId, current, allAttIds);
      lastSyncedVersionRef.current = currentVersionStr;
      // ONLY set server confirmed time when server explicitly returned 200 OK
      setServerConfirmedAt(new Date(response.updated_at));
    } catch (err) {
      console.warn('Server draft sync error:', err);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [draftId]);

  // Background sync every 4 seconds
  useEffect(() => {
    const interval = setInterval(syncToServer, 4000);
    return () => clearInterval(interval);
  }, [syncToServer]);

  // Clear draft
  const clearDraft = useCallback(async () => {
    isClearedRef.current = true;
    localStorage.removeItem(getLocalStorageKey(draftId));
    try {
      localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    } catch {}
    try {
      await deleteDraftFromServer(draftId);
    } catch {
      // Ignore
    }
    const freshData: TradeIdeaFormData = {
      ...initialData,
      client_id: generateUUID(),
    };
    setData(freshData);
    dataRef.current = freshData;
    setServerConfirmedAt(null);
    lastSyncedVersionRef.current = '';
  }, [draftId, initialData]);

  return {
    data,
    setData,
    serverConfirmedAt,
    isSyncing,
    syncToServer,
    clearDraft,
  };
}
