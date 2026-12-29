import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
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

  if (session.status === 'checking') return <p role="status">Đang kiểm tra phiên đăng nhập…</p>;
  if (session.status === 'error') return <>
    <p className="auth-error" role="alert">{session.message}</p>
    <button className="button outline" type="button" onClick={retrySession}>Thử lại</button>
  </>;
  if (!session.user) return <>
    <p>Bạn đang học với tư cách khách.</p>
    <Link className="button outline" to="/auth">Đăng nhập / Đăng ký</Link>
  </>;

  return <div className="auth-account" aria-busy={pending}>
    <p><strong>{session.user.name}</strong><br />{session.user.email}</p>
    {logoutError && <p className="auth-error" role="alert">{logoutError}</p>}
    <button className="button outline" type="button" disabled={pending} onClick={handleLogout}>
      {pending ? 'Đang đăng xuất…' : 'Đăng xuất'}
    </button>
  </div>;
}

function AuthForm({ auth }: { auth: AuthSession }) {
  const [register, setRegister] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (auth.pending) return;
    const form = new FormData(event.currentTarget);
    const credentials = { email: String(form.get('email') ?? ''), password };
    setError('');
    try {
      if (register) await auth.register({ ...credentials, name: String(form.get('name') ?? '') });
      else await auth.login(credentials);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể gửi thông tin tài khoản. Vui lòng thử lại.');
    }
  }

  function switchMode() {
    setRegister(value => !value);
    setPassword('');
    setError('');
  }

  return <>
    <span className="eyebrow">{register ? 'TẠO TÀI KHOẢN' : 'MỪNG BẠN TRỞ LẠI'}</span>
    <h1>{register ? 'Bắt đầu hành trình' : 'Đăng nhập'}</h1>
    <p>Tiếp tục hành trình chinh phục tiếng Nhật của bạn.</p>
    <form onSubmit={submit} aria-busy={auth.pending}>
      {register && <label>Họ và tên<input name="name" autoComplete="name" placeholder="Tên của bạn" required maxLength={80} disabled={auth.pending} /></label>}
      <label>Email<input name="email" type="email" autoComplete="username" placeholder="ban@email.com" required maxLength={254} disabled={auth.pending} /></label>
      <label>Mật khẩu<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
        placeholder={register ? 'Ít nhất 8 ký tự' : undefined} required minLength={register ? 8 : undefined} maxLength={128}
        value={password} onChange={event => setPassword(event.target.value)} disabled={auth.pending} /></label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="button primary full" type="submit" disabled={auth.pending}>
        {auth.pending ? (register ? 'Đang đăng ký…' : 'Đang đăng nhập…') : (register ? 'Tạo tài khoản' : 'Đăng nhập')}
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </form>
    <p>{register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'} <button className="text-link" type="button"
      disabled={auth.pending} onClick={switchMode}>{register ? 'Đăng nhập' : 'Đăng ký'}</button></p>
  </>;
}

export function AuthPage({ auth, onboarded }: { auth: AuthSession; onboarded: boolean }) {
  const { session } = auth;
  const guest = session.status === 'ready' && session.user === null;
  const signedIn = session.status === 'ready' && session.user !== null;
  return <div className="auth-wrap">
    <div className="auth-art">
      <span className="brand-mark">言</span>
      <div><span className="eyebrow">YOUR JAPANESE JOURNEY</span><h2>Ngôn ngữ mới,<br />một chân trời mới.</h2>
        <p>Học tiếng Nhật theo nhịp điệu của riêng bạn.</p></div>
      <div className="auth-char">あ</div>
    </div>
    <div className="auth-form">
      {guest ? <AuthForm auth={auth} /> : <><h1>Tài khoản</h1><AuthAccount auth={auth} /></>}
      <div className="auth-learning-links">
        {signedIn && !onboarded && <Link className="text-link" to="/welcome">Thiết lập lộ trình</Link>}
        <Link className="text-link" to="/">{signedIn ? 'Tiếp tục học' : 'Học với tư cách khách'}</Link>
      </div>
    </div>
  </div>;
}
