import { Bar, BarChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import { vi } from 'react-day-picker/locale/vi';
import { Calendar } from '@/components/ui/calendar';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Progress } from '@/components/ui/progress';
import { questions } from './data';
import { lastDays, quizDays, reviewDays, skillAccuracy, streak } from './insights';
import type { Submission } from './activity';
import type { QuizResult } from './quiz';
import { dayKey, daysUntil, type ReviewSchedules } from './schedule';

const CHART_DAYS = 14;
const shortDay = (day: string) => day.slice(5).split('-').reverse().map(Number).join('/');
const upcoming = (day: string, today: string) => {
  const days = daysUntil(day, today);
  return days === 0 ? 'Hôm nay' : days === 1 ? 'Ngày mai' : `Ngày ${shortDay(day)}`;
};

type ProgressChartsProps = {
  results: QuizResult[]; activity: Submission[]; review: string[]; schedule: ReviewSchedules; goal: number; note?: string;
};

export default function ProgressCharts({ results, activity, review, schedule, goal, note }: ProgressChartsProps) {
  const today = dayKey(new Date());
  const days = quizDays(results, activity);
  const recent = lastDays(days, today, CHART_DAYS);
  const total = recent.reduce((sum, { count }) => sum + count, 0);
  // Whole, evenly spaced steps that reach the goal line and the tallest day.
  const highest = Math.max(goal, ...recent.map(({ count }) => count));
  const step = Math.ceil(highest / 4);
  const ticks = Array.from({ length: Math.ceil(highest / step) + 1 }, (_, index) => index * step);
  const reviews = reviewDays(review, schedule, today);
  const accuracy = skillAccuracy(results, questions);
  const inARow = streak(days, today);
  const dayLabel = (date: Date) => {
    const key = dayKey(date);
    return [date.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' }), key === today && 'hôm nay',
      days.has(key) && `${days.get(key)} lượt quiz`, reviews.has(key) && `${reviews.get(key)} bài cần ôn`].filter(Boolean).join(', ');
  };

  return <>
    {note && <p role="status" className="mb-3 text-sm text-muted-foreground">{note}</p>}
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid min-w-0 gap-4">
        <Card data-part="daily-chart" role="region" aria-labelledby="daily-chart-title">
          <CardHeader>
            <CardTitle><h3 id="daily-chart-title" className="text-base font-bold">Lượt quiz mỗi ngày</h3></CardTitle>
            <CardDescription>{total ? `${total} lượt trong ${CHART_DAYS} ngày qua. Đường đứt nét là mục tiêu ${goal} lượt mỗi ngày.` : `Chưa có lượt quiz nào trong ${CHART_DAYS} ngày qua.`}</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={{ count: { label: 'Lượt quiz', color: 'var(--primary)' } }} className="aspect-auto h-52 w-full">
              <BarChart data={recent} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} accessibilityLayer>
                <CartesianGrid vertical={false}/>
                <XAxis dataKey="day" tickFormatter={shortDay} tickLine={false} axisLine={false} tickMargin={8} minTickGap={12}/>
                <YAxis width={24} allowDecimals={false} tickLine={false} axisLine={false} domain={[0, ticks[ticks.length - 1]]} ticks={ticks}/>
                <ChartTooltip content={<ChartTooltipContent hideIndicator labelFormatter={(_, items) => shortDay(String(items[0]?.payload.day))}/>}/>
                <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}/>
                <ReferenceLine y={goal} stroke="var(--muted-foreground)" strokeDasharray="4 4"/>
              </BarChart>
            </ChartContainer>
            <table className="sr-only"><caption>Lượt quiz mỗi ngày</caption>
              <thead><tr><th scope="col">Ngày</th><th scope="col">Lượt quiz</th></tr></thead>
              <tbody>{recent.map(({ day, count }) => <tr key={day}><th scope="row">{shortDay(day)}</th><td>{count}</td></tr>)}</tbody>
            </table>
          </CardContent>
        </Card>
        <Card data-part="skill-accuracy" role="region" aria-labelledby="skill-accuracy-title">
          <CardHeader>
            <CardTitle><h3 id="skill-accuracy-title" className="text-base font-bold">Tỷ lệ đúng theo kỹ năng</h3></CardTitle>
            <CardDescription>{accuracy.length ? 'Tính trên mọi câu đã làm, câu bỏ qua tính là chưa đúng.' : 'Làm một bài kiểm tra để biết kỹ năng nào cần luyện thêm.'}</CardDescription>
          </CardHeader>
          {accuracy.length > 0 && <CardContent><ul className="grid gap-4">{accuracy.map(({ skill, correct, total: asked }) => {
            const percentage = Math.round(correct / asked * 100);
            return <li key={skill} className="grid gap-1.5">
              <div className="flex justify-between gap-3"><span className="font-semibold">{skill}</span>
                <span className="text-muted-foreground tabular-nums">{correct}/{asked} câu · <b className="text-foreground">{percentage}%</b></span></div>
              <Progress value={percentage} aria-label={`Tỷ lệ đúng ${skill}`} className="[&_[data-slot=progress-track]]:h-2"/>
            </li>;
          })}</ul></CardContent>}
        </Card>
      </div>
      <Card data-part="study-calendar" role="region" aria-labelledby="study-calendar-title">
        <CardHeader>
          <CardTitle><h3 id="study-calendar-title" className="text-base font-bold">Lịch học</h3></CardTitle>
          <CardDescription>{inARow ? `Bạn đang học ${inARow} ngày liên tiếp.` : 'Làm một lượt quiz để bắt đầu chuỗi ngày học.'}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Calendar locale={vi} showOutsideDays={false} className="w-full p-0 [--cell-size:--spacing(11)]"
            labels={{ labelGridcell: dayLabel }}
            modifiers={{ studied: date => days.has(dayKey(date)), due: date => reviews.has(dayKey(date)) }}
            modifiersClassNames={{
              studied: 'bg-primary! text-primary-foreground! font-semibold',
              due: 'after:absolute after:bottom-1.5 after:left-1/2 after:size-1.5 after:-translate-x-1/2 after:rounded-full after:bg-current',
            }}
            classNames={{ day: 'relative grid aspect-square flex-1 place-items-center rounded-lg text-sm tabular-nums', week: 'mt-1 flex w-full gap-1', today: 'ring-2 ring-primary ring-inset' }}/>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-sm bg-primary"/>Có làm quiz</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-1.5 rounded-full bg-foreground"/>Có bài cần ôn</li>
            <li className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded-sm ring-2 ring-primary ring-inset"/>Hôm nay</li>
          </ul>
          {reviews.size > 0 && <div className="border-t pt-4">
            <h4 className="mb-2 font-semibold">Sắp đến lịch ôn</h4>
            <ul data-part="upcoming-reviews" className="grid gap-1.5">{[...reviews].slice(0, 4).map(([day, count]) =>
              <li key={day} className="flex justify-between gap-3"><span className="text-muted-foreground">{upcoming(day, today)}</span><span className="font-semibold">{count} bài</span></li>)}</ul>
          </div>}
        </CardContent>
      </Card>
    </div>
  </>;
}
