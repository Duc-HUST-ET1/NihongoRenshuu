import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, ChevronRight } from 'lucide-react';
import { ButtonLink } from '@/components/button-link';
import { ChoiceButton } from '@/components/choice-button';
import { Eyebrow } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DAILY_QUIZ_OPTIONS } from './activity';
import type { Prefs } from './prefs';
import type { StudySettings } from './study';

type OnboardingProps = { prefs: Prefs; update: (settings: Partial<StudySettings>) => void };

const levels = [['N5', 'Mới bắt đầu'], ['N4', 'Sơ cấp'], ['N3', 'Trung cấp'], ['N2', 'Trên trung cấp'], ['N1', 'Nâng cao']];

const Step = ({ mark, eyebrow, title, text, children, actions }: {
  mark?: ReactNode; eyebrow: string; title: string; text: ReactNode; children?: ReactNode; actions: ReactNode;
}) => <Card className="mx-auto max-w-2xl md:my-10"><CardContent className="grid gap-5 md:p-4">
  {mark && <span aria-hidden="true" className="grid size-12 place-items-center rounded-xl bg-primary font-jp text-2xl font-bold text-primary-foreground">{mark}</span>}
  <div className="grid gap-2"><Eyebrow>{eyebrow}</Eyebrow><h1 className="text-[27px] leading-tight font-bold tracking-tight">{title}</h1><p className="text-[15px] text-muted-foreground">{text}</p></div>
  {children}
  <div className="flex flex-wrap gap-3">{actions}</div>
</CardContent></Card>;

export default function OnboardingPages({ prefs, update }: OnboardingProps) {
  const { step = 'welcome' } = useParams();
  const navigate = useNavigate();
  if (step === 'level') return <Step eyebrow="BƯỚC 1 / 2" title="Bạn đang hướng tới cấp độ nào?" text="Chọn mục tiêu JLPT để cá nhân hóa nội dung học."
    actions={<><ButtonLink variant="outline" to="/welcome">Quay lại</ButtonLink><ButtonLink className="ml-auto" to="/onboarding/goal">Tiếp tục <ChevronRight aria-hidden="true"/></ButtonLink></>}>
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">{levels.map(([level, note]) => <ChoiceButton key={level} selected={prefs.level === level} onClick={() => update({ level })}>
      <b className="text-lg">{level}</b><small className="text-[13px] text-muted-foreground">{note}</small></ChoiceButton>)}</div>
  </Step>;
  if (step === 'goal') return <Step eyebrow="BƯỚC 2 / 2" title="Mỗi ngày bạn muốn làm mấy lượt quiz?" text="Mục tiêu nhỏ và đều đặn sẽ giúp bạn tiến bộ bền vững."
    actions={<><ButtonLink variant="outline" to="/onboarding/level">Quay lại</ButtonLink><ButtonLink className="ml-auto" to="/onboarding/done">Hoàn tất <Check aria-hidden="true"/></ButtonLink></>}>
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{DAILY_QUIZ_OPTIONS.map(count => <ChoiceButton key={count} selected={prefs.dailyQuizzes === count} onClick={() => update({ dailyQuizzes: count })}>
      <b className="text-base">{count} lượt</b><small className="text-[13px] text-muted-foreground">{count <= 1 ? 'Nhẹ nhàng' : count <= 3 ? 'Cân bằng' : 'Tập trung'}</small></ChoiceButton>)}</div>
  </Step>;
  if (step === 'done') return <Step mark={<Check className="size-7"/>} eyebrow="LỘ TRÌNH ĐÃ SẴN SÀNG" title="Bắt đầu thật nhẹ nhàng nhé!"
    text={<>Mục tiêu của bạn: <b>{prefs.level}</b> · <b>{prefs.dailyQuizzes} lượt quiz mỗi ngày</b></>}
    actions={<Button onClick={() => { update({ onboarded: true }); navigate('/'); }}>Đến trang tổng quan <ChevronRight aria-hidden="true"/></Button>}/>;
  return <Step mark="言" eyebrow="BẮT ĐẦU HÀNH TRÌNH" title="Rất vui được học cùng bạn!" text="Hãy cá nhân hóa lộ trình để Kotoba gợi ý nội dung phù hợp với mục tiêu tiếng Nhật của bạn."
    actions={<><ButtonLink to="/onboarding/level">Thiết lập lộ trình <ChevronRight aria-hidden="true"/></ButtonLink><ButtonLink variant="link" className="px-3" to="/">Để sau</ButtonLink></>}/>;
}
