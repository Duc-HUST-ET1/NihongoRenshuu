import { useState } from 'react';
import { ButtonLink } from '@/components/button-link';
import { Button } from '@/components/ui/button';
import type { AuthSession } from './useAuthSession';

export function AuthAccount({ auth }: { auth: AuthSession }) {
  const [logoutError, setLogoutError] = useState('');
  const [leaving, setLeaving] = useState(false);
  const { session, retrySession, logout } = auth;
  // Unsent study changes go out before the sign-out request itself.
  const pending = auth.pending || leaving;

  async function handleLogout() {
    setLogoutError('');
    setLeaving(true);
    try {
      await logout();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Không thể đăng xuất. Vui lòng thử lại.');
    } finally {
      setLeaving(false);
    }
  }

  if (session.status === 'checking') return <p role="status" className="text-muted-foreground">Đang kiểm tra phiên đăng nhập…</p>;
  if (session.status === 'error') return <>
    <p className="text-sm font-semibold text-destructive" role="alert">{session.message}</p>
    <Button variant="outline" type="button" onClick={retrySession}>Thử lại</Button>
  </>;
  if (!session.user) return <>
    <p className="text-muted-foreground">Bạn đang học với tư cách khách.</p>
    <ButtonLink variant="outline" to="/auth">Đăng nhập / Đăng ký</ButtonLink>
  </>;

  return <div data-part="auth-account" aria-busy={pending} className="grid justify-items-start gap-3">
    <p><strong>{session.user.name}</strong><br />{session.user.email}</p>
    {logoutError && <p className="text-sm font-semibold text-destructive" role="alert">{logoutError}</p>}
    <Button variant="outline" type="button" disabled={pending} onClick={handleLogout}>
      {pending ? 'Đang đăng xuất…' : 'Đăng xuất'}
    </Button>
  </div>;
}
