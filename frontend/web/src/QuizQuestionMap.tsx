import { Check, Flag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { QuizAttempt } from './quiz';

type QuestionMapProps = { attempt: QuizAttempt; current: number; answers: (number | null)[]; flagged: number[]; onSelect: (index: number) => void };

export function QuizQuestionMap({ attempt, current, answers, flagged, onSelect }: QuestionMapProps) {
  return <>
    <div data-part="qmap" className="grid grid-cols-5 gap-2">{attempt.questions.map((question, index) => {
      const isAnswered = answers[index] !== null;
      const isFlagged = flagged.includes(index);
      const isCurrent = index === current;
      const label = `Câu ${index + 1}${isCurrent ? ', hiện tại' : ''}, ${isAnswered ? 'đã trả lời' : 'chưa trả lời'}${isFlagged ? ', đã đánh dấu' : ''}`;
      return <Button key={question.id} variant={isAnswered ? 'secondary' : 'outline'} aria-label={label} aria-current={isCurrent ? 'step' : undefined} onClick={() => onSelect(index)}
        className="relative px-0 tabular-nums aria-[current=step]:border-primary aria-[current=step]:ring-2 aria-[current=step]:ring-primary">
        {index + 1}
        {isAnswered && <Check className="absolute right-1 bottom-1 size-3!" aria-hidden="true"/>}
        {isFlagged && <Flag className="absolute top-1 right-1 size-3! fill-current" aria-hidden="true"/>}
      </Button>;
    })}</div>
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
      <span className="flex items-center gap-1.5"><Check className="size-3.5" aria-hidden="true"/> Đã trả lời</span>
      <span className="flex items-center gap-1.5"><Flag className="size-3.5" aria-hidden="true"/> Đánh dấu xem lại</span>
    </p>
  </>;
}
