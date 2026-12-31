import { useState, type FormEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/button-link';
import { Eyebrow } from '@/components/page';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { AuthAccount } from './AuthAccount';
import type { AuthSession } from './useAuthSession';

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
    <div className="grid gap-1.5">
      <Eyebrow>{register ? 'TẠO TÀI KHOẢN' : 'MỪNG BẠN TRỞ LẠI'}</Eyebrow>
      <h1 className="text-[28px] font-bold tracking-tight">{register ? 'Bắt đầu hành trình' : 'Đăng nhập'}</h1>
      <p className="text-muted-foreground">Tiếp tục hành trình chinh phục tiếng Nhật của bạn.</p>
    </div>
    <form onSubmit={submit} aria-busy={auth.pending} className="grid gap-4 [&_label]:grid [&_label]:gap-2 [&_label]:text-sm [&_label]:font-semibold">
      {register && <label>Họ và tên<Input name="name" autoComplete="name" placeholder="Tên của bạn" required maxLength={80} disabled={auth.pending} /></label>}
      <label>Email<Input name="email" type="email" autoComplete="username" placeholder="ban@email.com" required maxLength={254} disabled={auth.pending} /></label>
      <label>Mật khẩu<Input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
        placeholder={register ? 'Ít nhất 8 ký tự' : undefined} required minLength={register ? 8 : undefined} maxLength={128}
        value={password} onChange={event => setPassword(event.target.value)} disabled={auth.pending} /></label>
      {error && <p className="text-sm font-semibold text-destructive" role="alert">{error}</p>}
      <Button className="w-full" type="submit" disabled={auth.pending}>
        {auth.pending ? (register ? 'Đang đăng ký…' : 'Đang đăng nhập…') : (register ? 'Tạo tài khoản' : 'Đăng nhập')}
        <ChevronRight aria-hidden="true" />
      </Button>
    </form>
    <p className="text-sm text-muted-foreground">{register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'} <Button variant="link" type="button"
      disabled={auth.pending} onClick={switchMode}>{register ? 'Đăng nhập' : 'Đăng ký'}</Button></p>
  </>;
}

export default function AuthPage({ auth, onboarded }: { auth: AuthSession; onboarded: boolean }) {
  const { session } = auth;
  const guest = session.status === 'ready' && session.user === null;
  const signedIn = session.status === 'ready' && session.user !== null;
  return <Card className="mx-auto max-w-5xl gap-0 py-0 md:my-6 md:grid md:min-h-[540px] md:grid-cols-2">
    <div className="relative flex min-h-44 flex-col justify-end gap-2 overflow-hidden bg-feature p-6 text-white md:p-9">
      <Eyebrow className="text-white/85">YOUR JAPANESE JOURNEY</Eyebrow>
      <h2 className="text-2xl leading-snug font-bold tracking-tight md:text-[32px]">Ngôn ngữ mới,<br />một chân trời mới.</h2>
      <p className="text-white/85">Học tiếng Nhật theo nhịp điệu của riêng bạn.</p>
      <span aria-hidden="true" className="pointer-events-none absolute -top-6 -right-3 font-jp text-[170px] leading-none text-white/12 md:top-auto md:right-2 md:bottom-28 md:text-[240px]">あ</span>
    </div>
    <div data-part="auth-form" className="grid content-center gap-5 p-6 md:p-10">
      {guest ? <AuthForm auth={auth} /> : <><h1 className="text-[28px] font-bold tracking-tight">Tài khoản</h1><AuthAccount auth={auth} /></>}
      <div className="flex flex-wrap gap-x-6">
        {signedIn && !onboarded && <ButtonLink variant="link" to="/welcome">Thiết lập lộ trình</ButtonLink>}
        <ButtonLink variant="link" to="/">{signedIn ? 'Tiếp tục học' : 'Học với tư cách khách'}</ButtonLink>
      </div>
    </div>
  </Card>;
}
