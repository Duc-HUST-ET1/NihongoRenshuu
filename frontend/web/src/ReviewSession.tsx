import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, PartyPopper, Play, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/button-link';
import { Heading } from '@/components/page';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from '@/components/ui/item';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Progress } from '@/components/ui/progress';
import { lessonSkills } from './data';
import { CatalogStatus, loadFullLesson, useLessonCatalog } from './lessonCatalog';
import { LearningResourceStatus, useLearningResource } from './LearningResource';
import type { LessonSummary } from './learningApi';
import { reviewSessionPool } from './review';
import { ReviewQuiz } from './ReviewQuiz';
import { answerSession, dayKey, describeDue, dueLessons, isDue, rateReview, startSession, type ReviewSchedules } from './schedule';
import type { StudyView } from './study';
import { WordList } from './WordList';

export type RateReview = (id: string, remembered: boolean) => void;
// `rated` holds the lessons in the order they were finished; `forgotten` the ones missed at least once.
export type SessionResult = { total: number; rated: string[]; forgotten: string[] };

const allSkills = 'Tất cả kỹ năng';

function FlashcardNote({ lessonId }: { lessonId: string }) {
  const resource = useLearningResource(lessonId, loadFullLesson);
  if (resource.state.status !== 'ready') return <LearningResourceStatus resource={resource} label="ghi nhớ và ví dụ"/>;
  const { detail, words, examples: [example] } = resource.state.data;
  return <>
    <p className="text-muted-foreground">{detail}</p>
    {words && <WordList words={words}/>}
    {example && <p className="rounded-lg bg-muted px-4 py-3"><span lang="ja" className="font-jp text-lg">{example.jp}</span><br/><span className="text-muted-foreground">{example.vi}</span></p>}
  </>;
}

function Flashcards({ lessons, schedule, onRate, onFinish }: {
  lessons: LessonSummary[]; schedule: ReviewSchedules; onRate: RateReview; onFinish: (result: SessionResult) => void;
}) {
  const [session, setSession] = useState(() => startSession(lessons.map(lesson => lesson.id)));
  const [revealed, setRevealed] = useState(false);
  const question = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState(0);
  // The button that was just pressed is gone, so keyboard and screen reader users follow the card.
  useEffect(() => { if (revealed) answer.current?.focus(); else if (turn) question.current?.focus(); }, [revealed, turn]);

  const lesson = lessons.find(item => item.id === session.queue[0])!;
  const today = dayKey(new Date());
  const finish = ({ total, done, forgotten }: typeof session) => onFinish({ total, forgotten, rated: [...done, ...forgotten.filter(id => !done.includes(id))] });
  const rate = (remembered: boolean) => {
    onRate(lesson.id, remembered);
    const next = answerSession(session, remembered);
    if (!next.queue.length) { finish(next); return; }
    setSession(next);
    setRevealed(false);
    setTurn(turn + 1);
  };
  return <>
    <Heading eyebrow={`FLASHCARD · ĐÃ NHỚ ${session.done.length}/${session.total}`} title="Ôn tập"
      action={<Button variant="outline" onClick={() => finish(session)}>Kết thúc</Button>}/>
    <Progress className="mb-5" value={session.done.length} max={session.total} aria-label="Tiến độ phiên ôn"/>
    <Card data-session-card="" className="mx-auto max-w-2xl text-center">
      <CardContent className="grid justify-items-center gap-6 py-6">
        <Badge variant="secondary">{lesson.skill} · {lesson.level}</Badge>
        <div ref={question} tabIndex={-1} lang="ja" className={`font-jp leading-normal wrap-anywhere outline-none ${lesson.japanese.length > 6 ? 'text-3xl' : 'text-6xl'}`}>{lesson.japanese}</div>
        {revealed ? <div ref={answer} tabIndex={-1} data-session-answer="" className="grid w-full gap-4 border-t pt-6 text-[15px] leading-relaxed outline-none">
          {lesson.reading && <span lang="ja" className="font-jp text-lg text-primary">{lesson.reading}</span>}
          <b className="text-xl font-bold">{lesson.meaning}</b>
          <FlashcardNote key={lesson.id} lessonId={lesson.id}/>
        </div> : <Button onClick={() => setRevealed(true)}>Hiện đáp án</Button>}
      </CardContent>
      {revealed && <CardFooter data-session-actions="" className="grid grid-cols-2 gap-3">
        <Button variant="outline" className="h-auto flex-col gap-0.5 py-3" onClick={() => rate(false)}>
          <span className="flex items-center gap-2"><RotateCcw aria-hidden="true"/>Chưa nhớ</span><small className="text-xs font-normal opacity-80">Hiện lại trong phiên này</small></Button>
        <Button className="h-auto flex-col gap-0.5 py-3" onClick={() => rate(true)}>
          <span className="flex items-center gap-2"><Check aria-hidden="true"/>Đã nhớ</span>
          <small className="text-xs font-normal opacity-90">Ôn lại: {describeDue(rateReview(schedule[lesson.id], true, today), today).toLowerCase()}</small></Button>
      </CardFooter>}
    </Card>
  </>;
}

function SessionSummary({ result: { total, rated, forgotten }, lessons, prefs, onAgain }: {
  result: SessionResult; lessons: LessonSummary[]; prefs: StudyView; onAgain: () => void;
}) {
  const today = dayKey(new Date());
  const due = dueLessons(prefs.review, prefs.schedule, today).length;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const left = total - rated.length;
  return <Card data-session-summary="" className="mx-auto max-w-2xl">
    <CardContent className="grid gap-6 py-6">
      <div className="grid justify-items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-secondary text-primary"><PartyPopper className="size-7" aria-hidden="true"/></span>
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold outline-none">{left ? 'Tạm dừng ở đây' : 'Xong phiên ôn!'}</h1>
        <p className="text-muted-foreground">{left ? `Bạn đã ôn ${rated.length}/${total} mục. ${left} mục còn lại giữ nguyên lịch.` : `Bạn đã ôn ${total} mục.`}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-center">
        <div className="rounded-xl bg-muted p-4"><dt className="text-sm text-muted-foreground">Nhớ ngay</dt><dd data-remembered="" className="text-3xl font-bold text-success tabular-nums">{rated.length - forgotten.length}</dd></div>
        <div className="rounded-xl bg-muted p-4"><dt className="text-sm text-muted-foreground">Có lúc quên</dt><dd data-forgotten="" className="text-3xl font-bold text-destructive tabular-nums">{forgotten.length}</dd></div>
      </dl>
      {rated.length > 0 && <ItemGroup aria-label="Ngày ôn tiếp theo" className="gap-2">{rated.map(id => {
        const lesson = lessons.find(item => item.id === id);
        return lesson && <Item key={id} role="listitem" variant="outline" size="sm">
          <ItemContent><ItemTitle>{lesson.title}</ItemTitle></ItemContent>
          <ItemActions><Badge variant={isDue(prefs.schedule[id], today) ? 'default' : 'secondary'}>{describeDue(prefs.schedule[id], today)}</Badge></ItemActions>
        </Item>;
      })}</ItemGroup>}
    </CardContent>
    <CardFooter className="flex flex-wrap justify-center gap-3">
      <ButtonLink variant={due ? 'outline' : 'default'} to="/review">Về danh sách ôn tập</ButtonLink>
      {due > 0 && <Button onClick={onAgain}><Play aria-hidden="true"/>Ôn {due} mục còn đến hạn</Button>}
    </CardFooter>
  </Card>;
}

export default function ReviewSession({ prefs, onRate }: { prefs: StudyView; onRate: RateReview }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { lessons, loading, complete } = useLessonCatalog();
  const [mode, setMode] = useState('flashcard');
  const [count, setCount] = useState('Tất cả');
  const [order, setOrder] = useState('Tuần tự');
  const [skill, setSkill] = useState(allSkills);
  // Fixed when the session starts: rating a lesson changes what is due.
  const [playing, setPlaying] = useState<LessonSummary[] | null>(null);
  const [result, setResult] = useState<SessionResult | null>(null);

  const onlyDue = params.has('due');
  const chosen = params.get('ids');
  const today = dayKey(new Date());
  const pool = onlyDue ? dueLessons(prefs.review, prefs.schedule, today) : reviewSessionPool(prefs.review, chosen);
  const available = pool.flatMap(id => lessons.find(lesson => lesson.id === id) ?? []);
  const skills = lessonSkills.filter(value => available.some(lesson => lesson.skill === value));
  const matching = available.filter(lesson => skill === allSkills || lesson.skill === skill);
  const items = count === 'Tất cả' ? matching : matching.slice(0, Number(count));
  const start = (list: LessonSummary[]) => { setResult(null); setPlaying(list); };

  // "Ôn N mục" goes straight to the cards, once every service has answered or failed.
  const ready = onlyDue && !loading && !playing && !result && available.length > 0;
  useEffect(() => { if (ready) start(available); }, [ready]);

  if (result) return <div><SessionSummary result={result} lessons={lessons} prefs={prefs}
    onAgain={() => { setPlaying(null); setResult(null); setParams({ due: '1' }); }}/></div>;
  if (playing) {
    const finish = (next: SessionResult) => {
      setPlaying(null);
      if (next.rated.length) setResult(next);
      else if (onlyDue) navigate('/review');
    };
    return <div>{mode === 'quiz' && !onlyDue
      ? <ReviewQuiz lessonIds={playing.map(lesson => lesson.id).join(',')} onRate={onRate} onFinish={finish}/>
      : <Flashcards lessons={playing} schedule={prefs.schedule} onRate={onRate} onFinish={finish}/>}</div>;
  }

  if (!pool.length || (onlyDue && complete && !available.length)) return <div>
    <Heading eyebrow="PHIÊN ÔN TẬP" title="Sẵn sàng ghi nhớ?"/>
    <Empty className="border border-dashed bg-card">
      <EmptyHeader>
        <EmptyTitle>{prefs.review.length ? 'Không có mục nào cần ôn lúc này' : 'Danh sách ôn tập đang trống'}</EmptyTitle>
        <EmptyDescription>{prefs.review.length ? 'Bạn vẫn có thể tự chọn mục để luyện thêm.' : 'Hãy lưu nội dung từ thư viện trước.'}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><ButtonLink to={prefs.review.length ? '/review' : '/library'}>{prefs.review.length ? 'Về danh sách ôn tập' : 'Khám phá thư viện'}</ButtonLink></EmptyContent>
    </Empty>
  </div>;

  if (onlyDue || (loading && !available.length)) return <div>
    <Heading eyebrow="PHIÊN ÔN TẬP" title="Sẵn sàng ghi nhớ?"/><CatalogStatus/>
  </div>;

  const field = 'grid gap-2 text-sm font-semibold';
  return <div>
    <Heading eyebrow="PHIÊN ÔN TẬP" title="Sẵn sàng ghi nhớ?" sub={chosen === null ? 'Tự chọn nội dung và cách ôn.' : `Chỉ ôn ${pool.length} mục bạn đã chọn.`}/>
    <Card data-session-setup="">
      <CardContent className="grid gap-5 py-2 sm:grid-cols-2">
        <label className={field}>Kỹ năng<NativeSelect value={skill} onChange={event => setSkill(event.target.value)}>
          <NativeSelectOption>{allSkills}</NativeSelectOption>{skills.map(value => <NativeSelectOption key={value}>{value}</NativeSelectOption>)}</NativeSelect></label>
        <label className={field}>Chế độ<NativeSelect value={mode} onChange={event => setMode(event.target.value)}>
          <NativeSelectOption value="flashcard">Flashcard</NativeSelectOption><NativeSelectOption value="quiz">Trắc nghiệm</NativeSelectOption></NativeSelect></label>
        <label className={field}>Số lượng<NativeSelect value={count} onChange={event => setCount(event.target.value)}>
          {['5', '10', '20', 'Tất cả'].map(value => <NativeSelectOption key={value}>{value}</NativeSelectOption>)}</NativeSelect></label>
        <label className={field}>Thứ tự<NativeSelect value={order} onChange={event => setOrder(event.target.value)}>
          <NativeSelectOption>Tuần tự</NativeSelectOption><NativeSelectOption>Ngẫu nhiên</NativeSelectOption></NativeSelect></label>
        <Button className="sm:col-span-2 sm:justify-self-start" disabled={!items.length}
          onClick={() => start(order === 'Ngẫu nhiên' ? shuffle(items) : items)}><Play aria-hidden="true"/>Bắt đầu · {items.length} mục</Button>
      </CardContent>
    </Card>
    {!complete && <CatalogStatus/>}
  </div>;
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last -= 1) {
    const pick = Math.floor(Math.random() * (last + 1));
    [result[last], result[pick]] = [result[pick], result[last]];
  }
  return result;
}
