import { useRef, useState, type ReactNode } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { ChoiceButton } from '@/components/choice-button';
import { Heading } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { ACTIVITY_KEY, DAILY_QUIZ_OPTIONS } from './activity';
import { AuthAccount } from './AuthAccount';
import { ModalDialog } from './ModalDialog';
import type { Prefs } from './prefs';
import { QUIZ_PREFS_KEY } from './quizStorage';
import { STUDY_KEY, type StudySettings } from './study';
import { StudySyncStatus } from './StudySync';
import type { AccountStudy } from './useAccountStudy';
import type { AuthSession } from './useAuthSession';
import { THEME_KEY, type Theme } from './theme';
import type { ThemeSetting } from './useTheme';

const sections = [['profile', 'Hồ sơ'], ['learning', 'Mục tiêu học'], ['preferences', 'Tùy chọn'], ['account', 'Tài khoản']];

const themes: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Sáng', icon: Sun }, { value: 'dark', label: 'Tối', icon: Moon }, { value: 'system', label: 'Theo máy', icon: Monitor },
];

const Section = ({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) =>
  <Card id={id} role="region" aria-labelledby={`${id}-title`} className="scroll-mt-22">
    <CardHeader>
      <CardTitle><h2 id={`${id}-title`} className="text-lg font-bold">{title}</h2></CardTitle>
      {description && <CardDescription>{description}</CardDescription>}
    </CardHeader>
    <CardContent className="grid justify-items-start gap-4">{children}</CardContent>
  </Card>;

function EraseDevice() {
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const erase = () => {
    for (const key of [QUIZ_PREFS_KEY, ACTIVITY_KEY, STUDY_KEY, THEME_KEY]) localStorage.removeItem(key);
    location.reload();
  };
  return <>
    <Button ref={opener} variant="link" className="text-destructive" aria-haspopup="dialog" onClick={() => setAsking(true)}>Xóa dữ liệu học trên thiết bị</Button>
    {asking && <ModalDialog title="Xóa dữ liệu học trên thiết bị?" closeLabel="Đóng xác nhận xóa" returnFocus={opener} onClose={() => setAsking(false)}
      description={<p>Bài đã học, danh sách ôn tập, kết quả và cài đặt lưu trên thiết bị này sẽ mất, gồm cả thay đổi chưa gửi lên tài khoản. Dữ liệu đã lưu trên tài khoản vẫn còn.</p>}
      footer={<><Button variant="outline" data-dialog-initial-focus onClick={() => setAsking(false)}>Giữ lại</Button><Button variant="destructive" onClick={erase}>Xóa dữ liệu</Button></>}/>}
  </>;
}

export default function SettingsPage({ prefs, update, auth, study, theme }: {
  theme: ThemeSetting; prefs: Prefs; update: (settings: Partial<StudySettings>) => void; auth: AuthSession; study: AccountStudy;
}) {
  const field = 'grid w-full max-w-md gap-2 font-semibold';
  return <>
    <Heading eyebrow="CÁ NHÂN HÓA" title="Cài đặt" sub="Điều chỉnh trải nghiệm học phù hợp với bạn."/>
    <div className="grid items-start gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
      <nav aria-label="Mục cài đặt" className="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1.5 lg:sticky lg:top-22 lg:flex-col">
        {sections.map(([id, label]) => <a key={id} href={`#${id}`} className="flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-accent hover:text-accent-foreground">{label}</a>)}
      </nav>
      <div data-part="settings-panels" className="grid min-w-0 gap-4">
        <Section id="profile" title="Thông tin hồ sơ" description={study.accountId ? 'Hồ sơ, mục tiêu và tùy chọn được lưu vào tài khoản của bạn.' : 'Tùy chọn hồ sơ lưu trên thiết bị này.'}>
          <label className={field}>Tên hiển thị<Input className="font-normal" value={prefs.name} maxLength={80} onChange={event => update({ name: event.target.value })}/></label>
        </Section>
        <Section id="learning" title="Mục tiêu học tập" description="Thiết lập lộ trình học tiếng Nhật của bạn.">
          <label className={field}>Trình độ JLPT mục tiêu<NativeSelect value={prefs.level} onChange={event => update({ level: event.target.value })}>
            {['N5', 'N4', 'N3', 'N2', 'N1'].map(level => <NativeSelectOption key={level}>{level}</NativeSelectOption>)}</NativeSelect></label>
          <label className={field}>Mục tiêu hằng ngày<NativeSelect value={prefs.dailyQuizzes} onChange={event => update({ dailyQuizzes: Number(event.target.value) })}>
            {DAILY_QUIZ_OPTIONS.map(count => <NativeSelectOption key={count} value={count}>{count} lượt quiz mỗi ngày</NativeSelectOption>)}</NativeSelect></label>
        </Section>
        <Section id="preferences" title="Tùy chọn" description="Cá nhân hóa cách học.">
          <label className="flex min-h-11 w-full items-center justify-between gap-4 font-semibold"><span>Hiện furigana</span><Switch checked={prefs.furigana} onCheckedChange={furigana => update({ furigana })}/></label>
          <div role="group" aria-labelledby="theme-label" className="grid w-full gap-2">
            <h3 id="theme-label" className="font-semibold">Giao diện</h3>
            <div data-part="theme-choices" className="grid grid-cols-3 gap-2.5 sm:max-w-md">{themes.map(({ value, label, icon: Icon }) =>
              <ChoiceButton key={value} selected={theme.choice === value} onClick={() => theme.choose(value)}><Icon aria-hidden="true"/><b className="text-sm">{label}</b></ChoiceButton>)}</div>
            <p className="text-sm text-muted-foreground">Lựa chọn giao diện chỉ áp dụng trên thiết bị này.</p>
          </div>
        </Section>
        <Section id="account" title="Tài khoản">
          <AuthAccount auth={auth}/>
          <StudySyncStatus study={study}/>
          <EraseDevice/>
        </Section>
      </div>
    </div>
  </>;
}
