import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Heading } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { questionsForLesson } from './data';
import { isApiLessonId, loadQuestions } from './learningApi';
import { loadFullLesson } from './lessonCatalog';
import { LearningResourceStatus, useLearningResource } from './LearningResource';
import { ListeningPlayer } from './ListeningPlayer';
import { ListeningTranscript } from './ListeningTranscript';
import { ReadingPassage } from './ReadingPassage';
import { reviewCards, type ReviewSource } from './review';
import type { RateReview, SessionResult } from './ReviewSession';

// Lessons served by an API take their questions from it, like their own quiz does.
async function loadReview(lessonIds: string, signal: AbortSignal) {
  const sources = await Promise.all(lessonIds.split(',').map(async (id): Promise<ReviewSource> => {
    const [lesson, questions] = await Promise.all([loadFullLesson(id, signal),
      isApiLessonId(id) ? loadQuestions(id, signal) : questionsForLesson(id)]);
    return { lesson, questions };
  }));
  return reviewCards(sources);
}

// A lesson counts as remembered when all of its questions were answered correctly.
export function ReviewQuiz({ lessonIds, onRate, onFinish }: { lessonIds: string; onRate: RateReview; onFinish: (result: SessionResult) => void }) {
  const resource = useLearningResource(lessonIds, loadReview);
  const [index, setIndex] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [missed, setMissed] = useState(false);
  const [rated, setRated] = useState<string[]>([]);
  const [forgotten, setForgotten] = useState<string[]>([]);
  const data = resource.state.status === 'ready' ? resource.state.data : undefined;
  const total = new Set(data?.cards.map(card => card.lessonId)).size;
  const heading = useRef<HTMLDivElement>(null);
  useEffect(() => { if (index) heading.current?.focus(); }, [index]);
  const exit = <Button variant="outline" onClick={() => onFinish({ total, rated, forgotten })}>Kết thúc</Button>;

  if (!data || !data.cards.length) return <>
    <Heading eyebrow="TRẮC NGHIỆM" title="Ôn tập" action={exit}/>
    {data ? <Empty className="border border-dashed bg-card"><EmptyHeader><EmptyTitle>Chưa có câu trắc nghiệm</EmptyTitle>
      <EmptyDescription>Các mục này chưa có câu hỏi. Hãy ôn bằng flashcard.</EmptyDescription></EmptyHeader></Empty>
      : <LearningResourceStatus resource={resource} label="câu hỏi ôn tập"/>}
  </>;

  const { cards, withoutQuestions } = data;
  const card = cards[index];
  const { question } = card;
  const correct = pick === question.answer;
  const check = () => {
    setRevealed(true);
    if (!card.last) { setMissed(missed || !correct); return; }
    const remembered = correct && !missed;
    onRate(card.lessonId, remembered);
    setRated([...rated, card.lessonId]);
    if (!remembered) setForgotten([...forgotten, card.lessonId]);
    setMissed(false);
  };
  const next = () => {
    if (index === cards.length - 1) { onFinish({ total, rated, forgotten }); return; }
    setIndex(index + 1);
    setPick(null);
    setRevealed(false);
  };
  return <>
    <Heading eyebrow={`TRẮC NGHIỆM · ${index + 1}/${cards.length}`} title="Ôn tập" action={exit}
      sub={withoutQuestions.length ? `Bỏ qua vì chưa có câu hỏi: ${withoutQuestions.join(', ')}.` : undefined}/>
    <Progress className="mb-5" value={index + Number(revealed)} max={cards.length} aria-label="Tiến độ phiên ôn"/>
    <Card data-session-card="" className="mx-auto max-w-2xl">
      <CardContent className="grid gap-5 py-4">
        <Badge variant="secondary">{question.skill} · {question.level}</Badge>
        {card.passage && <ReadingPassage text={card.passage}/>}
        {card.listening && <ListeningPlayer key={card.lessonId} audioPath={card.listening.audioPath}/>}
        <div ref={heading} tabIndex={-1} data-question="" className="font-jp text-xl leading-relaxed outline-none">{question.prompt}</div>
        <div role="group" aria-label="Lựa chọn" className="grid gap-2.5">{question.options.map((option, i) =>
          <Button key={`${question.id}:${i}`} variant="outline" data-option="" aria-pressed={pick === i} disabled={revealed} onClick={() => setPick(i)}
            className={cn('h-auto min-h-13 w-full justify-start gap-3 text-left text-base font-normal disabled:opacity-100 aria-pressed:border-primary aria-pressed:bg-secondary',
              revealed && i === question.answer && 'border-success! bg-success/10! text-success', revealed && pick === i && !correct && 'border-destructive! bg-destructive/10! text-destructive')}>
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-sm font-bold text-foreground">{String.fromCharCode(65 + i)}</span>{option}
          </Button>)}
        </div>
        {revealed && <div data-session-answer="" role="status" className="grid gap-2 rounded-xl bg-muted p-4 text-[15px]">
          <b className={cn('font-bold', correct ? 'text-success' : 'text-destructive')}>{correct ? 'Chính xác!' : `Đáp án: ${question.options[question.answer]}`}</b>
          <p>{question.explanation}</p>
          {card.listening && <ListeningTranscript transcript={card.listening.transcript}/>}
        </div>}
      </CardContent>
      <CardFooter data-session-actions="" className="justify-end">
        {revealed ? <Button onClick={next}>{index === cards.length - 1 ? 'Xem kết quả' : 'Câu tiếp theo'} <ChevronRight aria-hidden="true"/></Button>
          : <Button disabled={pick === null} onClick={check}>Kiểm tra đáp án</Button>}
      </CardFooter>
    </Card>
  </>;
}
