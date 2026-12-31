import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadStudy, ProgressSessionError, saveStudy } from './progressApi';
import { changeStudy, confirmStudy, emptyPending, fillMissingSettings, hasPending, readStudyStore, signInStudy, signOutStudy, STUDY_KEY, studyEntry, viewStudy, type PendingStudy, type StudyStore, type StudyView } from './study';
import type { AuthSession } from './useAuthSession';

const SEND_DELAY_MS = 400;
const RETRY_DELAY_MS = 30_000;
const SIGN_OUT_WAIT_MS = 3_000;

export type StudySync = { status: 'idle' | 'syncing' | 'synced' } | { status: 'error'; message: string; sessionEnded: boolean };

// Keeps the signed-in account's learned lessons, review list and settings in step with Progress.
// Every change is written to this browser first and sent afterwards, so learning goes on offline.
export function useAccountStudy({ session, retrySession }: AuthSession, device: StudyView, defaultName: string, clearDeviceLists: () => void) {
  const [store, setStore] = useState<StudyStore>(() => readStudyStore(localStorage));
  const [sync, setSync] = useState<StudySync>({ status: 'idle' });
  // Holds the store only while the browser refuses to save it.
  const unsaved = useRef<StudyStore | null>(null);
  const running = useRef<{ controller: AbortController; done: Promise<void> | null } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef({ device, session });
  useLayoutEffect(() => { latest.current = { device, session }; });

  // Another tab may have changed the store, so each change starts from the saved copy.
  const readStore = useCallback(() => unsaved.current ?? readStudyStore(localStorage), []);
  const updateStore = useCallback((change: (store: StudyStore) => StudyStore) => {
    const next = change(readStore());
    try {
      localStorage.setItem(STUDY_KEY, JSON.stringify(next));
      unsaved.current = null;
    } catch {
      unsaved.current = next;
    }
    setStore(next);
    return !unsaved.current;
  }, [readStore]);

  const signedInId = session.status === 'ready' ? session.user?.id ?? null : undefined;
  // While the session is being checked, the last account's data stays on screen.
  const accountId = signedInId === undefined ? store.current : signedInId;

  const exchange = useCallback(async (id: string, signal: AbortSignal) => {
    setSync({ status: 'syncing' });
    try {
      do {
        const { study, pending } = studyEntry(readStore(), id);
        // The first answer shows which settings the account lacks, so load before sending.
        const sent = study && hasPending(pending) ? pending : null;
        const confirmed = await (sent ? saveStudy(id, sent, signal) : loadStudy(id, signal));
        if (signal.aborted) return;
        updateStore(current => {
          const next = confirmStudy(current, id, confirmed, sent ?? emptyPending());
          if (study) return next;
          const { device, session } = latest.current;
          const name = device.name === defaultName && session.status === 'ready' && session.user ? session.user.name : device.name;
          return fillMissingSettings(next, id, { ...device, name });
        });
      } while (hasPending(studyEntry(readStore(), id).pending));
      setSync({ status: 'synced' });
    } catch (error) {
      if (signal.aborted) return;
      const sessionEnded = error instanceof ProgressSessionError;
      setSync({ status: 'error', sessionEnded, message: error instanceof Error ? error.message : 'Không thể đồng bộ dữ liệu học.' });
      if (!sessionEnded) timer.current = window.setTimeout(() => void startRef.current(), RETRY_DELAY_MS);
    }
  }, [defaultName, readStore, updateStore]);

  // One exchange at a time: a change made meanwhile goes out in its next round.
  const start = useCallback(() => {
    window.clearTimeout(timer.current);
    const current = running.current;
    const { session } = latest.current;
    if (!current || session.status !== 'ready' || !session.user) return Promise.resolve();
    current.done ??= exchange(session.user.id, current.controller.signal).finally(() => { current.done = null; });
    return current.done;
  }, [exchange]);
  const startRef = useRef(start);
  startRef.current = start;

  useLayoutEffect(() => {
    if (signedInId === undefined) return;
    if (signedInId === null) {
      updateStore(signOutStudy);
      setSync({ status: 'idle' });
      return;
    }
    // What a guest learned on this device moves to the account they sign in to. It leaves the
    // device list, so it cannot reach a second account or bring back a lesson removed later.
    const { learned, review, schedule } = latest.current.device;
    const saved = updateStore(current => signInStudy(current, signedInId, { learned, review, schedule }));
    if (saved && (learned.length || review.length)) clearDeviceLists();
    const controller = new AbortController();
    running.current = { controller, done: null };
    void startRef.current();
    return () => {
      window.clearTimeout(timer.current);
      controller.abort();
      running.current = null;
    };
    // Runs on a change of account only; clearDeviceLists is a new function on every render.
  }, [signedInId, updateStore]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STUDY_KEY || event.key === null) setStore(readStore());
    };
    // Coming back to the tab picks up what another device changed.
    const onReturn = () => {
      const store = readStore();
      const unsent = store.current !== null && hasPending(studyEntry(store, store.current).pending);
      if (document.visibilityState === 'visible' || unsent) void startRef.current();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [readStore]);

  return {
    accountId,
    sync,
    view: accountId ? viewStudy(studyEntry(store, accountId), device) : null,
    unsent: accountId ? hasPending(studyEntry(store, accountId).pending) : false,
    change(id: string, changes: (view: StudyView) => Partial<PendingStudy>) {
      updateStore(current => changeStudy(current, id, changes(viewStudy(studyEntry(current, id), latest.current.device))));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        // An exchange that was already running may have sent it.
        if (hasPending(studyEntry(readStore(), id).pending)) void startRef.current();
      }, SEND_DELAY_MS);
    },
    retry: () => {
      if (sync.status === 'error' && sync.sessionEnded) retrySession();
      else void start();
    },
    // Signing out ends the session that unsent changes need. They stay in this browser if sending
    // takes too long, and go out when the same account signs in here again.
    async flush() {
      if (!accountId || !hasPending(studyEntry(readStore(), accountId).pending)) return;
      await Promise.race([start(), new Promise(resolve => { window.setTimeout(resolve, SIGN_OUT_WAIT_MS); })]);
    },
  };
}

export type AccountStudy = ReturnType<typeof useAccountStudy>;
