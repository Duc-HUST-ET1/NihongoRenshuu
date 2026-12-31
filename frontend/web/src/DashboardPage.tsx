import { BookOpen, ChevronRight, CircleHelp, FileText, Headphones, Languages, Sparkles } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { ButtonLink } from '@/components/button-link';
import { EmptyState, Eyebrow, Heading, SectionHeading } from '@/components/page';
import { Card, CardContent } from '@/components/ui/card';
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { countQuizzesOn, readActivity } from './activity';
import { lessonSkills } from './data';
import type { LessonSummary } from './learningApi';
import { useLearningResource } from './LearningResource';
import { CatalogStatus, loadFullLesson, useLessonCatalog } from './lessonCatalog';
import { createLessonNavigationState } from './lessonNavigation';
import type { Prefs } from './prefs';
import { DUE_SESSION_PATH } from './review';
import { SaveButton } from './SaveButton';

const skillItems = [
  { label: lessonSkills[0], icon: Languages, description: 'Kanji và cách đọc' },
  { label: lessonSkills[1], icon: BookOpen, description: 'Từ vựng theo chủ đề' },
  { label: lessonSkills[2], icon: Sparkles, description: 'Mẫu câu thực tế' },
  { label: lessonSkills[3], icon: Headphones, description: 'Nghe hội thoại' },
  { label: lessonSkills[4], icon: FileText, description: 'Đọc đoạn văn ngắn' },
];

function FeaturedDetail({ lessonId }: { lessonId: string }) {
  const { state } = useLearningResource(lessonId, loadFullLesson);
  return <p className="text-[15px] text-white/85">{state.status === 'ready' ? state.data.detail : '\u00a0'}</p>;
}

function FeaturedLesson({ lesson, saved, onSave }: { lesson: LessonSummary; saved: boolean; onSave: () => void }) {
  const location = useLocation();
  return <>
    <div className="flex justify-between gap-4 text-[11px] font-semibold tracking-wide text-white/85"><span>BÀI HỌC GỢI Ý</span><span>{lesson.level} / {lesson.skill}</span></div>
    <div className="grid grow items-center gap-6 sm:grid-cols-[minmax(150px,2fr)_3fr]">
      <div lang="ja" className="grid min-h-44 place-content-center justify-items-center gap-3 self-stretch rounded-xl bg-card p-5 text-center font-jp text-foreground">
        <span className={cn('leading-tight', lesson.japanese.length > 6 ? 'text-2xl' : 'text-7xl')}>{lesson.japanese}</span>
        <small className="text-sm text-muted-foreground">{lesson.reading}</small>
      </div>
      <div className="grid justify-items-start gap-3">
        <Eyebrow className="text-white/85">{lesson.skill.toUpperCase()} · {lesson.topic}</Eyebrow>
        <h2 id="today-lesson-title" className="text-2xl leading-snug font-bold tracking-tight md:text-[28px]">{lesson.title}</h2>
        <p className="font-semibold">{lesson.meaning}</p>
        <FeaturedDetail key={lesson.id} lessonId={lesson.id}/>
        <div className="mt-1 flex gap-2.5">
          <ButtonLink to={`/learn/${lesson.id}`} state={createLessonNavigationState(location)}
            className="bg-white text-[#4b2fb0] shadow-none hover:bg-white/90">Mở bài học <ChevronRight aria-hidden="true"/></ButtonLink>
          <SaveButton saved={saved} title={lesson.title} onToggle={onSave}
            className="border-white/40 bg-white/15 text-white hover:border-white hover:bg-white/25 hover:text-white dark:border-white/40 dark:bg-white/15 dark:hover:bg-white/25 dark:aria-pressed:bg-white aria-pressed:bg-white aria-pressed:text-[#4b2fb0]"/>
        </div>
      </div>
    </div>
  </>;
}

function FeaturedMessage({ eyebrow, title, children, to, action }: { eyebrow: string; title: string; children: string; to?: string; action?: string }) {
  return <div className="grid grow content-center justify-items-start gap-3">
    <Eyebrow className="text-white/85">{eyebrow}</Eyebrow>
    <h2 id="today-lesson-title" className="text-2xl font-bold tracking-tight">{title}</h2>
    <p role={to ? undefined : 'status'} className="text-white/85">{children}</p>
    {to && <ButtonLink to={to} className="bg-white text-[#4b2fb0] shadow-none hover:bg-white/90">{action} <ChevronRight aria-hidden="true"/></ButtonLink>}
  </div>;
}

export default function DashboardPage({ prefs, dueCount, toggleReview }: { prefs: Prefs; dueCount: number; toggleReview: (id: string) => void }) {
  const location = useLocation();
  const catalog = useLessonCatalog();
  const { level, review, learned, dailyQuizzes: goal } = prefs;
  // Wait for both services, or the suggested lesson could change while it is being read.
  const loading = level === 'N5' && catalog.loading;
  const missing = level === 'N5' && !catalog.complete;
  const lessons = loading ? [] : catalog.lessons.filter(lesson => lesson.level === level);
  const [featured, ...others] = lessons.filter(lesson => !learned.includes(lesson.id));
  const next = others.slice(0, 2);
  const allLearned = !missing && lessons.length > 0 && !featured;
  const doneToday = countQuizzesOn(new Date(), prefs.quizResults, readActivity(localStorage));

  return <>
    <Heading eyebrow={`SỔ TAY HỌC TẬP · ${level}`} title="Học tiếng Nhật, từng chút một." sub={`Chào ${prefs.name}. Đây là nhịp học hôm nay của bạn.`}/>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section aria-labelledby="today-lesson-title" className="flex min-h-80 flex-col gap-5 rounded-2xl bg-feature p-5 text-white shadow-xl shadow-feature/20 md:p-6">
        {featured ? <FeaturedLesson lesson={featured} saved={review.includes(featured.id)} onSave={() => toggleReview(featured.id)}/>
          : missing ? <FeaturedMessage eyebrow={`${level} · BÀI HỌC GỢI Ý`} title={loading ? 'Đang tải bài học…' : 'Chưa tải được danh sách bài học'}>
            {loading ? 'Danh sách bài N5 sẽ hiện ngay sau đây.' : 'Các phần khác vẫn dùng được. Thử tải lại ở mục Bài học tiếp theo.'}</FeaturedMessage>
          : allLearned ? <FeaturedMessage eyebrow={`${level} · ĐÃ HOÀN THÀNH BÀI MẪU`} title="Bạn đã học hết bài mẫu ở cấp độ này!" to="/review" action="Đến góc ôn tập">
            Ôn lại những điều đã học để ghi nhớ lâu hơn.</FeaturedMessage>
          : <FeaturedMessage eyebrow={`${level} · NỘI DUNG ĐANG ĐƯỢC CHUẨN BỊ`} title="Bài học mẫu sẽ sớm có mặt." to="/library" action="Mở thư viện">
            Thư viện hiện có nội dung minh họa ở N5 và N4.</FeaturedMessage>}
      </section>
      <aside aria-label="Tổng quan học hôm nay" className="grid content-between gap-3">
        <Card><CardContent className="grid gap-3">
          <Eyebrow>MỤC TIÊU HÔM NAY</Eyebrow>
          <p data-part="goal-total"><strong className="text-4xl font-bold text-primary tabular-nums">{doneToday}</strong><span className="text-muted-foreground"> / {goal} lượt quiz</span></p>
          <Progress aria-label="Tiến độ mục tiêu hôm nay" value={Math.min(doneToday, goal)} max={goal}/>
          <p className="text-muted-foreground">{doneToday >= goal ? 'Bạn đã hoàn thành mục tiêu hôm nay.' : `Còn ${goal - doneToday} lượt quiz để đạt mục tiêu.`}</p>
        </CardContent></Card>
        <Card><CardContent>
          <dl data-part="ledger-facts" className="grid gap-3 *:flex *:items-baseline *:justify-between [&_dd]:text-xl [&_dd]:font-bold [&_dt]:text-muted-foreground [&_small]:text-sm [&_small]:font-normal [&_small]:text-muted-foreground">
            <div><dt>Bài đã học</dt><dd>{learned.length}<small> bài</small></dd></div>
            <div className="border-t pt-3"><dt>Cần ôn hôm nay</dt><dd data-due-count="">{dueCount}<small> / {review.length} mục</small></dd></div>
          </dl>
        </CardContent></Card>
        <ButtonLink variant={dueCount ? 'default' : 'secondary'} className="w-full justify-between" to={dueCount ? DUE_SESSION_PATH : '/review'}>
          {dueCount ? `Ôn ${dueCount} mục đến hạn` : 'Mở danh sách ôn tập'} <ChevronRight aria-hidden="true"/></ButtonLink>
      </aside>
    </div>

    <section aria-labelledby="skill-heading">
      <SectionHeading eyebrow="CHỌN MỘT HƯỚNG ĐI" title="Luyện theo kỹ năng" id="skill-heading"
        action={<ButtonLink variant="link" to="/library">Toàn bộ thư viện <ChevronRight aria-hidden="true"/></ButtonLink>}/>
      <nav aria-label="Chọn kỹ năng luyện tập" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {skillItems.map(({ label, icon: Icon, description }) => <Item key={label} variant="outline" render={<Link to={`/library?skill=${encodeURIComponent(label)}`}/>}
          className="flex-nowrap bg-card shadow-xs transition-colors hover:border-primary hover:bg-accent sm:last:col-span-2 lg:flex-col lg:items-start lg:last:col-span-1">
          <ItemMedia className="size-10 rounded-lg bg-secondary text-secondary-foreground"><Icon className="size-5" aria-hidden="true"/></ItemMedia>
          <ItemContent><ItemTitle className="text-[15px] font-semibold">{label}</ItemTitle><ItemDescription>{description}</ItemDescription></ItemContent>
        </Item>)}
      </nav>
    </section>

    <section aria-labelledby="next-heading">
      <SectionHeading eyebrow={`TRONG LỘ TRÌNH ${level}`} title="Bài học tiếp theo" id="next-heading"/>
      {next.length ? <ItemGroup className="gap-2.5">{next.map(lesson => <Item key={lesson.id} role="listitem" variant="outline" className="gap-3 bg-card shadow-xs max-sm:flex-wrap">
        <ItemMedia lang="ja" className={cn('min-w-16 justify-start font-jp text-primary max-sm:hidden', lesson.japanese.length > 6 ? 'max-w-52 text-base' : 'text-2xl')}>{lesson.japanese}</ItemMedia>
        <ItemContent className="min-w-40">
          <ItemTitle className="text-[15px] font-semibold"><h3>{lesson.title}</h3></ItemTitle>
          <ItemDescription>{lesson.skill} · {lesson.level} · {lesson.meaning}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <ButtonLink variant="link" className="px-2" to={`/learn/${lesson.id}`} state={createLessonNavigationState(location)}>Mở bài <ChevronRight aria-hidden="true"/></ButtonLink>
          <SaveButton saved={review.includes(lesson.id)} title={lesson.title} onToggle={() => toggleReview(lesson.id)}/>
        </ItemActions>
      </Item>)}</ItemGroup>
        : !missing && <EmptyState action={<ButtonLink variant="outline" to={allLearned ? '/review' : '/library'}>{allLearned ? 'Đến góc ôn tập' : 'Xem thư viện'}</ButtonLink>}>
          {allLearned ? 'Bạn đã hoàn thành toàn bộ bài mẫu ở cấp độ này.' : 'Chưa có bài chưa học khác trong lộ trình.'}</EmptyState>}
      {missing && <CatalogStatus/>}
    </section>
    <p className="mt-10 flex items-center gap-2 text-[13px] text-muted-foreground"><CircleHelp className="size-4 shrink-0" aria-hidden="true"/> Nội dung và kết quả luyện tập là dữ liệu mẫu phục vụ trải nghiệm prototype.</p>
  </>;
}
