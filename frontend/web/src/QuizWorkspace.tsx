import type { ReactNode, Ref, RefObject } from 'react';
import { Flag } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ModalDialog } from './ModalDialog';
import type { QuizAttempt } from './quiz';
import { QuizQuestionMap } from './QuizQuestionMap';

type QuizWorkspaceProps = {
  attempt: QuizAttempt; index: number; answers: (number | null)[]; flagged: number[];
  topic: string; note?: string; media?: ReactNode; disabled?: boolean; heading: Ref<HTMLHeadingElement>;
  listOpen: boolean; returnFocus: RefObject<HTMLElement | null>; onListOpen: (open: boolean) => void;
  onAnswer: (choice: number) => void; onFlag: () => void; onSelect: (index: number) => void; onFinish: (opener: HTMLElement) => void;
};

// The question being answered, its controls and the list of all questions. Shared by quizzes and mock exams.
export function QuizWorkspace({ attempt, index, answers, flagged, topic, note, media, disabled = false, heading, listOpen, returnFocus, onListOpen, onAnswer, onFlag, onSelect, onFinish }: QuizWorkspaceProps) {
  const question = attempt.questions[index];
  const total = attempt.questions.length;
  const answered = answers.filter(choice => choice !== null).length;
  const isFlagged = flagged.includes(index);
  const map = <QuizQuestionMap attempt={attempt} current={index} answers={answers} flagged={flagged} onSelect={onSelect}/>;
  return <>
    <div role="group" aria-label="Tiến độ câu hỏi" className="mb-4 flex items-center justify-between gap-3 rounded-xl border bg-card p-3 pl-4 lg:hidden">
      <div className="grid text-sm"><strong>Câu {index + 1}/{total}</strong><span className="text-muted-foreground">{answered}/{total} câu đã trả lời</span></div>
      <Button variant="outline" aria-haspopup="dialog" onClick={event => { returnFocus.current = event.currentTarget; onListOpen(true); }}>Danh sách câu</Button>
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <Card data-part="question-card" role="article"><CardContent className="grid gap-5">
        <Progress aria-label="Vị trí trong bài" value={index + 1} max={total} className="[&_[data-slot=progress-track]]:h-1.5"/>
        <div className="grid gap-2">
          <Badge variant="secondary">Câu {index + 1}/{total} · {question.level} · {topic}</Badge>
          {note && <p className="text-muted-foreground">{note}</p>}
        </div>
        <h2 id="quiz-question-heading" ref={heading} tabIndex={-1} className="scroll-mt-24 font-jp text-[21px] leading-relaxed font-medium wrap-anywhere outline-none md:text-2xl">{question.prompt}</h2>
        {media}
        <RadioGroup key={question.id} data-part="quiz-answer-options" name={`quiz-answer-${attempt.id}-${question.id}`} aria-labelledby="quiz-question-heading" className="gap-2.5"
          disabled={disabled} value={answers[index] === null ? null : String(answers[index])} onValueChange={value => onAnswer(Number(value))}>
          {question.options.map((option, choice) => <label key={choice} className="flex min-h-14 cursor-pointer items-center gap-3.5 rounded-xl border bg-card px-4 py-3 text-base transition-colors hover:border-primary hover:bg-accent has-data-checked:border-primary has-data-checked:bg-secondary has-data-disabled:cursor-not-allowed">
            <RadioGroupItem value={String(choice)}/>
            <span data-part="quiz-option-text" className="min-w-0 wrap-anywhere">{String.fromCharCode(65 + choice)}. {option}</span>
          </label>)}
        </RadioGroup>
        <div className="flex flex-wrap justify-between gap-3">
          <div data-part="quiz-step-controls" className="flex grow gap-2.5 *:max-sm:flex-1">
            <Button variant="outline" disabled={index === 0} onClick={() => onSelect(index - 1)}>← Trước</Button>
            <Button onClick={event => index < total - 1 ? onSelect(index + 1) : onFinish(event.currentTarget)}>{index === total - 1 ? 'Hoàn tất' : 'Tiếp theo →'}</Button>
          </div>
          <Button variant={isFlagged ? 'secondary' : 'outline'} className="max-sm:w-full" aria-pressed={isFlagged} onClick={onFlag}><Flag fill={isFlagged ? 'currentColor' : 'none'} aria-hidden="true"/>{isFlagged ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}</Button>
        </div>
      </CardContent></Card>
      <Card data-part="quiz-desktop-nav" role="complementary" aria-labelledby="question-nav-title" className="sticky top-22 max-lg:hidden"><CardContent className="grid gap-3">
        <h2 id="question-nav-title" className="text-base font-bold">Danh sách câu hỏi</h2>
        <p className="text-muted-foreground">{answered}/{total} câu đã trả lời</p>
        {map}
      </CardContent></Card>
    </div>
    {listOpen && <ModalDialog title="Danh sách câu hỏi" closeLabel="Đóng danh sách câu hỏi" returnFocus={returnFocus} onClose={() => onListOpen(false)}
      description={<p>{answered} đã trả lời · {total - answered} chưa trả lời</p>}
      footer={<Button variant="outline" data-dialog-initial-focus onClick={() => onListOpen(false)}>Tiếp tục làm</Button>}>{map}</ModalDialog>}
  </>;
}

export function QuizTitle({ eyebrow, title, action }: { eyebrow: ReactNode; title: string; action?: ReactNode }) {
  return <header data-part="quiz-top" className="mb-5 flex items-center justify-between gap-4">
    <div className="min-w-0">{eyebrow}<h1 className="mt-1 text-2xl leading-tight font-bold tracking-tight wrap-anywhere md:text-[28px]">{title}</h1></div>
    {action}
  </header>;
}
