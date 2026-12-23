import { useCallback, useEffect, useRef, useState } from 'react';
import { loadAuthSession, loginAccount, logoutAccount, registerAccount, type AuthCredentials, type AuthUser, type Registration } from './authApi';

type SessionState = { status: 'checking' } | { status: 'error'; message: string }
  | { status: 'ready'; user: AuthUser | null };

export function useAuthSession() {
  const [session, setSession] = useState<SessionState>({ status: 'checking' });
  const [pending, setPending] = useState(false);
  const sessionRequest = useRef<AbortController | null>(null);
  const mutation = useRef<AbortController | null>(null);

  const retrySession = useCallback(() => {
    if (mutation.current) return;
    sessionRequest.current?.abort();
    const controller = new AbortController();
    sessionRequest.current = controller;
    setSession({ status: 'checking' });
    void loadAuthSession(controller.signal).then(user => {
      if (!controller.signal.aborted) setSession({ status: 'ready', user });
    }, (error: unknown) => {
      if (!controller.signal.aborted) setSession({ status: 'error', message: error instanceof Error ? error.message
        : 'Không thể kiểm tra phiên. Vui lòng thử lại.' });
    });
  }, []);

  useEffect(() => {
    retrySession();
    return () => {
      sessionRequest.current?.abort();
      mutation.current?.abort();
    };
  }, [retrySession]);

  async function changeSession(request: (signal: AbortSignal) => Promise<AuthUser | null>) {
    if (mutation.current) return;
    sessionRequest.current?.abort();
    const controller = new AbortController();
    mutation.current = controller;
    setPending(true);
    try {
      const user = await request(controller.signal);
      if (!controller.signal.aborted) setSession({ status: 'ready', user });
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return {
    session,
    pending,
    retrySession,
    register: (registration: Registration) => changeSession(signal => registerAccount(registration, signal)),
    login: (credentials: AuthCredentials) => changeSession(signal => loginAccount(credentials, signal)),
    logout: () => changeSession(logoutAccount),
  };
}

export type AuthSession = ReturnType<typeof useAuthSession>;
