import { BookOpen, Bookmark, Check, Target } from 'lucide-react';
import { EmptyState, Heading, SectionHeading } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { AccountProgress } from './AccountProgress';
import { CatalogStatus, useLessonCatalog } from './lessonCatalog';
import type { Prefs } from './prefs';
import { ProgressInsights } from './ProgressInsights';
import { QuizHistory } from './QuizResults';
import type { AuthSession } from './useAuthSession';

export default function ProgressPage({ prefs, dueCount, auth }: { prefs: Prefs; dueCount: number; auth: AuthSession }) {
  const { lessons, complete } = useLessonCatalog();
  const { learned, history, quizResults } = prefs;
  const total = history.length + quizResults.length;
  const signedIn = auth.session.status === 'ready' && Boolean(auth.session.user);
  const stats = [
    { label: 'Bài đã học', value: learned.length, icon: BookOpen },
    { label: signedIn ? 'Bài đánh giá trên thiết bị' : 'Bài đánh giá', value: total, icon: Target },
    { label: 'Mục cần ôn hôm nay', value: dueCount, icon: Bookmark },
  ];
  return <>
    <Heading eyebrow="HÀNH TRÌNH CỦA BẠN" title="Tiến độ học tập" sub={`Mục tiêu JLPT hiện tại: ${prefs.level}. Cứ tiếp tục đều đặn nhé!`}/>
    <dl className="grid gap-3 sm:grid-cols-3">{stats.map(({ label, value, icon: Icon }) => <Card key={label} data-part="stat-card"><CardContent className="flex items-center gap-4">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary"><Icon className="size-5"/></span>
      <div className="flex flex-col-reverse"><dt className="text-muted-foreground">{label}</dt><dd className="text-2xl font-bold tabular-nums">{value}</dd></div>
    </CardContent></Card>)}</dl>

    <SectionHeading eyebrow="NHỊP HỌC" title="Hoạt động của bạn"/>
    <ProgressInsights prefs={prefs} auth={auth}/>

    <SectionHeading eyebrow="LỊCH SỬ GẦN ĐÂY" title="Bài đã học"/>
    {learned.length > 0 && !complete && <CatalogStatus/>}
    {learned.length ? <ItemGroup className="gap-2.5">{learned.slice().reverse().map(id => {
      const lesson = lessons.find(item => item.id === id);
      return lesson && <Item key={id} role="listitem" variant="outline" className="flex-nowrap bg-card shadow-xs">
        <ItemMedia lang="ja" aria-hidden="true" className="size-11 rounded-lg bg-secondary font-jp text-lg text-secondary-foreground">{lesson.japanese.slice(0, 2)}</ItemMedia>
        <ItemContent><ItemTitle className="text-[15px] font-semibold">{lesson.title}</ItemTitle><ItemDescription>{lesson.skill} · {lesson.level}</ItemDescription></ItemContent>
        <ItemActions><Badge variant="secondary" className="text-success"><Check aria-hidden="true"/>Đã học</Badge></ItemActions>
      </Item>;
    })}</ItemGroup> : <EmptyState>Hoạt động học tập của bạn sẽ xuất hiện ở đây.</EmptyState>}

    <AccountProgress auth={auth}/>
    <SectionHeading eyebrow="KẾT QUẢ ĐÁNH GIÁ" title={signedIn ? 'Kết quả luyện tập trên thiết bị' : 'Kết quả luyện tập'}/>
    {total ? <>
      <p className="mb-3 text-sm text-muted-foreground">{total} lượt đánh giá đã lưu · {quizResults.length} lượt có dữ liệu luyện tập, {history.length} bản ghi cũ / thi thử.</p>
      <QuizHistory results={quizResults} legacy={history} groupSkillRetries/>
    </> : <EmptyState>Chưa có bài đánh giá nào.</EmptyState>}
  </>;
}
