import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { Bookmark, Check, ChevronRight } from 'lucide-react';
import { ButtonLink } from '@/components/button-link';
import { BackLink, EmptyState, Eyebrow, Heading } from '@/components/page';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { questionsForLesson, sampleLessons, type Lesson } from './data';
import { isApiLessonId, loadLesson } from './learningApi';
import { LearningResourceStatus, useLearningResource } from './LearningResource';
import { createLessonNavigationState, getApiLessonNavigation, getLessonReturnTo } from './lessonNavigation';
import { ListeningPlayer } from './ListeningPlayer';
import { ListeningTranscript } from './ListeningTranscript';
import type { Prefs } from './prefs';
import { ReadingPassage } from './ReadingPassage';
import { WordList } from './WordList';

type LessonPageProps = { prefs: Prefs; toggleReview: (id: string) => void; markLearned: (id: string) => void };

export default function LessonPage(props: LessonPageProps) {
  const { id } = useParams();
  const { state } = useLocation();
  return id && (isApiLessonId(id) || getApiLessonNavigation(state, id))
    ? <ApiLessonPage key={id} lessonId={id} {...props}/>
    : <LessonDetail {...props} lesson={sampleLessons.find(item => item.id === id)}/>;
}

// A lesson on several characters separates them with spaces, and its readings the same way.
function readingPairs({ japanese, reading }: Lesson): [string, string][] {
  const parts = japanese.split(' ');
  const readings = reading.split(' ');
  return parts.length === readings.length ? parts.map((part, index) => [part, readings[index]]) : [[japanese, reading]];
}

function ReturnLink() {
  const { pathname, search, label } = getLessonReturnTo(useLocation().state);
  return <BackLink to={{ pathname, search }} replace>{label}</BackLink>;
}

function ApiLessonPage({ lessonId, ...props }: LessonPageProps & { lessonId: string }) {
  const resource = useLearningResource(lessonId, loadLesson);
  if (resource.state.status === 'ready') return <LessonDetail {...props} lesson={resource.state.data}/>;
  return <>
    <ReturnLink/>
    <Heading eyebrow="HỌC TẬP" title={`Bài học ${lessonId}`}/>
    <LearningResourceStatus resource={resource} label={`bài học ${lessonId}`}/>
  </>;
}

function LessonDetail({ prefs, toggleReview, markLearned, lesson }: LessonPageProps & { lesson?: Lesson }) {
  const location = useLocation();
  const apiLesson = getApiLessonNavigation(location.state, lesson?.id);
  const lessonState = createLessonNavigationState(getLessonReturnTo(location.state), apiLesson);
  const [showReading, setShowReading] = useState(prefs.furigana);
  if (!lesson) return <EmptyState page title="Không tìm thấy bài học." action={<ButtonLink to="/library">Về thư viện</ButtonLink>}/>;

  const hasPractice = apiLesson ? apiLesson.questionCount > 0 : isApiLessonId(lesson.id) || questionsForLesson(lesson.id).length > 0;
  const saved = prefs.review.includes(lesson.id);
  const learned = prefs.learned.includes(lesson.id);
  const heading = 'text-base font-bold';
  return <>
    <ReturnLink/>
    <Heading eyebrow={`${lesson.skill.toUpperCase()} · ${lesson.level}`} title={lesson.title} sub={lesson.passage || lesson.listening ? lesson.detail : undefined}
      action={<Button variant={saved ? 'secondary' : 'outline'} onClick={() => toggleReview(lesson.id)}><Bookmark fill={saved ? 'currentColor' : 'none'} aria-hidden="true"/>{saved ? 'Đã lưu' : 'Lưu ôn tập'}</Button>}/>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <Card data-part="detail-panel" className="gap-6 px-(--card-spacing) text-[15px]">
        {lesson.listening ? <>
          <ListeningPlayer audioPath={lesson.listening.audioPath}/>
          <details data-part="listening-transcript-disclosure" className="rounded-xl border px-4">
            <summary className="flex min-h-13 cursor-pointer items-center gap-2 font-semibold text-primary [details[open]>&>svg]:rotate-90"><ChevronRight className="size-4 transition-transform" aria-hidden="true"/>Lời thoại</summary>
            <ListeningTranscript transcript={lesson.listening.transcript}/>
          </details>
        </> : lesson.passage ? <ReadingPassage text={lesson.passage}/> : <>
          <button type="button" data-part="detail-japanese" aria-pressed={showReading} aria-label={showReading ? 'Ẩn furigana' : 'Hiện furigana'} onClick={() => setShowReading(!showReading)}
            className="grid min-h-52 place-content-center justify-items-center gap-4 rounded-xl bg-secondary p-6 text-secondary-foreground transition-colors hover:bg-accent">
            <span lang="ja" className={cn('flex flex-wrap justify-center gap-x-4 gap-y-2 font-jp leading-normal wrap-anywhere', lesson.japanese.length > 6 ? 'text-[28px]' : 'text-[68px]')}>
              {readingPairs(lesson).map(([japanese, reading]) => <ruby key={japanese}>{japanese}{showReading && reading !== japanese && <rt className="text-[.4em]">{reading}</rt>}</ruby>)}
            </span>
            <span className="text-[13px] text-muted-foreground">Nhấn để {showReading ? 'ẩn' : 'hiện'} furigana</span>
          </button>
          <section className="grid gap-1.5"><h3 className={heading}>Ý nghĩa</h3><p className="text-muted-foreground">{lesson.meaning}</p></section>
          <section className="grid gap-1.5"><h3 className={heading}>Ghi nhớ</h3><p className="text-muted-foreground">{lesson.detail}</p></section>
          {lesson.words && <section className="grid gap-1.5"><h3 className={heading}>Từ trong bài</h3><WordList words={lesson.words}/></section>}
          <section className="grid gap-3"><h3 className={heading}>Ví dụ</h3>
            {lesson.examples.map((example, index) => <div key={index} className="border-l-2 border-primary/40 pl-4">
              <button type="button" aria-pressed={showReading} aria-label={showReading ? 'Ẩn furigana ví dụ' : 'Hiện furigana ví dụ'} onClick={() => setShowReading(!showReading)}
                className="min-h-11 rounded-md text-left font-jp text-xl hover:text-primary"><ruby lang="ja">{example.jp}{showReading && <rt>{example.reading}</rt>}</ruby></button>
              <p className="text-muted-foreground">{example.vi}</p>
            </div>)}
          </section>
        </>}
        {lesson.skill === 'Nghe hiểu' && !lesson.listening && <p className="text-muted-foreground">Bài này chưa có audio.</p>}
        <div data-part="practice-callout" className="grid justify-items-start gap-3 rounded-xl border bg-accent p-5">
          {hasPractice ? <>
            <b>Luyện tập cùng bài học</b>
            <p className="text-muted-foreground">Trả lời câu hỏi về nội dung vừa học và xem giải thích sau khi nộp.</p>
            <ButtonLink variant="outline" to={`/quiz?lessonId=${encodeURIComponent(lesson.id)}`} state={lessonState}>Luyện bài này <ChevronRight aria-hidden="true"/></ButtonLink>
          </> : <p className="text-muted-foreground">Bài này chưa có câu hỏi mẫu.</p>}
        </div>
        <Button onClick={() => markLearned(lesson.id)}><Check aria-hidden="true"/> Đánh dấu đã học</Button>
      </Card>
      <Card role="complementary"><CardContent className="grid gap-3">
        <Eyebrow>TIẾN ĐỘ BÀI HỌC</Eyebrow>
        <div data-part="aside-number" className="text-4xl font-bold text-primary tabular-nums">{learned ? '100' : '0'}<small className="text-lg">%</small></div>
        <Progress aria-label="Tiến độ bài học" value={learned ? 100 : 0}/>
        <p className="text-muted-foreground">{learned ? 'Bạn đã hoàn thành bài học này.' : 'Bắt đầu học để ghi nhận tiến độ.'}</p>
        <dl className="mt-1 grid gap-3 border-t pt-4 *:grid *:gap-1">
          <div><dt><Eyebrow>CHỦ ĐỀ</Eyebrow></dt><dd>{lesson.topic}</dd></div>
          <div><dt><Eyebrow>CẤP ĐỘ</Eyebrow></dt><dd>{lesson.level}</dd></div>
        </dl>
      </CardContent></Card>
    </div>
  </>;
}
