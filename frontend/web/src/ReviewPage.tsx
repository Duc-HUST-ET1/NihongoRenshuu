import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bookmark, CalendarCheck2, ChevronRight, Play, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/button-link';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { lessonSkills } from './data';
import { Heading } from './Heading';
import { CatalogStatus, useLessonCatalog } from './lessonCatalog';
import { createLessonNavigationState } from './lessonNavigation';
import { DUE_SESSION_PATH, reviewSessionPath, sortReviewItems, type ReviewSort } from './review';
import { SaveButton } from './SaveButton';
import { dayKey, describeDue, dueLessons, isDue, MAX_STAGE, nextReviewDay } from './schedule';
import type { StudyView } from './study';

const sorts: ReviewSort[] = ['Mới lưu', 'Đến hạn trước', 'A → Z', 'Cấp độ'];

function DueCard({ review, schedule }: Pick<StudyView, 'review' | 'schedule'>) {
  const today = dayKey(new Date());
  const due = dueLessons(review, schedule, today).length;
  const next = nextReviewDay(review, schedule, today);
  return <Card data-due-card="" className="mb-6">
    <CardHeader>
      <CardTitle><h2 className="flex items-center gap-2 text-lg font-bold"><CalendarCheck2 className="size-5 text-primary" aria-hidden="true"/>Cần ôn hôm nay</h2></CardTitle>
      <CardDescription>{due ? 'Nhớ được thì mục sẽ quay lại sau lâu hơn, quên thì ôn lại ngay.' : 'Bạn đã ôn hết các mục đến hạn. Hẹn gặp lại!'}</CardDescription>
      <CardAction>{due > 0 && <ButtonLink to={DUE_SESSION_PATH} className="max-sm:hidden"><Play aria-hidden="true"/>Ôn {due} mục</ButtonLink>}</CardAction>
    </CardHeader>
    <CardContent className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
      <p><strong className="text-4xl font-bold text-primary tabular-nums">{due}</strong> <span className="text-muted-foreground">/ {review.length} mục đã lưu</span></p>
      {next && <p className="text-muted-foreground">Lần tới: <b className="font-semibold text-foreground">{describeDue(schedule[review.find(id => schedule[id]?.dueOn === next.day)!], today).toLowerCase()}</b>, {next.count} mục</p>}
      {due > 0 && <ButtonLink to={DUE_SESSION_PATH} className="w-full sm:hidden"><Play aria-hidden="true"/>Ôn {due} mục</ButtonLink>}
    </CardContent>
  </Card>;
}

export function ReviewPage({ prefs, toggleReview, removeReview }: {
  prefs: StudyView; toggleReview: (id: string) => void; removeReview: (ids: string[]) => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { lessons, complete } = useLessonCatalog();
  const [tab, setTab] = useState('all');
  const [skill, setSkill] = useState('Tất cả');
  const [level, setLevel] = useState('Tất cả');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ReviewSort>('Mới lưu');
  const [selected, setSelected] = useState<string[]>([]);
  const { review, schedule } = prefs;
  const today = dayKey(new Date());

  const matching = lessons.filter(lesson => review.includes(lesson.id) && (skill === 'Tất cả' || lesson.skill === skill)
    && (level === 'Tất cả' || lesson.level === level) && `${lesson.title} ${lesson.meaning}`.toLowerCase().includes(query.toLowerCase()));
  const groups = [
    { value: 'all', label: 'Tất cả', items: matching },
    { value: 'due', label: 'Hôm nay', items: matching.filter(lesson => isDue(schedule[lesson.id], today)) },
    { value: 'later', label: 'Sắp tới', items: matching.filter(lesson => !isDue(schedule[lesson.id], today)) },
  ];
  const items = sortReviewItems(groups.find(group => group.value === tab)!.items, review, sort, schedule);
  const checked = selected.filter(id => review.includes(id));

  if (!review.length) return <div data-page="">
    <Heading eyebrow="GÓC ÔN TẬP" title="Danh sách đã lưu"/>
    <Empty className="border border-dashed bg-card py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Bookmark/></EmptyMedia>
        <EmptyTitle>Danh sách đang trống</EmptyTitle>
        <EmptyDescription>Lưu kanji, từ vựng, ngữ pháp hoặc bài nghe để app nhắc bạn ôn đúng lúc.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><ButtonLink to="/library">Khám phá thư viện</ButtonLink></EmptyContent>
    </Empty>
  </div>;

  return <div data-page="">
    <Heading eyebrow="GÓC ÔN TẬP" title="Danh sách đã lưu" sub="Ôn đúng lúc sắp quên để nhớ lâu hơn."
      action={<ButtonLink variant="outline" to="/review/session">Tự chọn phiên ôn <ChevronRight aria-hidden="true"/></ButtonLink>}/>
    <DueCard review={review} schedule={schedule}/>

    <Tabs value={tab} onValueChange={value => setTab(String(value))}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList aria-label="Lọc theo ngày ôn">{groups.map(({ value, label, items: { length } }) =>
          <TabsTrigger key={value} value={value}>{label} <span className="text-xs tabular-nums opacity-75">{length}</span></TabsTrigger>)}</TabsList>
        <Button variant="link" disabled={!items.length} onClick={() => setSelected(items.map(item => item.id))}>Chọn tất cả</Button>
      </div>
      <div role="group" aria-label="Bộ lọc" className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">
        <div className="relative col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" aria-hidden="true"/>
          <Input type="search" className="pl-9" aria-label="Tìm trong danh sách" placeholder="Tìm trong danh sách…" value={query} onChange={event => setQuery(event.target.value)}/>
        </div>
        <NativeSelect data-filter="skill" aria-label="Kỹ năng" value={skill} onChange={event => setSkill(event.target.value)}>
          <NativeSelectOption value="Tất cả">Mọi kỹ năng</NativeSelectOption>{lessonSkills.map(value => <NativeSelectOption key={value}>{value}</NativeSelectOption>)}
        </NativeSelect>
        <NativeSelect data-filter="level" aria-label="Cấp độ" value={level} onChange={event => setLevel(event.target.value)}>
          <NativeSelectOption value="Tất cả">Mọi cấp độ</NativeSelectOption><NativeSelectOption>N5</NativeSelectOption><NativeSelectOption>N4</NativeSelectOption>
        </NativeSelect>
        <NativeSelect data-filter="sort" className="max-lg:col-span-2" aria-label="Sắp xếp" value={sort} onChange={event => setSort(event.target.value as ReviewSort)}>
          {sorts.map(value => <NativeSelectOption key={value}>{value}</NativeSelectOption>)}
        </NativeSelect>
      </div>

      {checked.length > 0 && <div data-bulkbar="" role="group" aria-label="Các mục đã chọn"
        className="flex flex-wrap items-center gap-2 rounded-xl bg-secondary px-4 py-2 text-sm font-semibold text-secondary-foreground">
        <span className="mr-auto">Đã chọn {checked.length} mục</span>
        <Button variant="ghost" onClick={() => { removeReview(checked); setSelected([]); }}><Trash2 aria-hidden="true"/>Xóa khỏi danh sách</Button>
        <Button onClick={() => navigate(reviewSessionPath(checked))}><Play aria-hidden="true"/>Ôn các mục đã chọn</Button>
      </div>}
      {!complete && <CatalogStatus/>}

      <TabsContent value={tab}>
        {items.length ? <ItemGroup className="gap-2.5">{items.map(lesson => {
          const plan = schedule[lesson.id];
          return <Item key={lesson.id} role="listitem" variant="outline" className="flex-nowrap gap-3 bg-card shadow-xs">
            <Checkbox aria-label={`Chọn ${lesson.title}`} checked={selected.includes(lesson.id)}
              onCheckedChange={on => setSelected(on ? [...selected, lesson.id] : selected.filter(id => id !== lesson.id))}/>
            <ItemMedia className="size-12 rounded-lg bg-secondary font-jp text-xl text-secondary-foreground max-sm:hidden" lang="ja" aria-hidden="true">{lesson.japanese.slice(0, 2)}</ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="text-[15px] font-semibold">{lesson.title}</ItemTitle>
              <ItemDescription>{lesson.skill} · {lesson.level} · {lesson.meaning}</ItemDescription>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Badge variant={isDue(plan, today) ? 'default' : 'secondary'}>{describeDue(plan, today)}</Badge>
                <span>{plan ? `Mức nhớ ${plan.stage}/${MAX_STAGE}` : 'Chưa ôn lần nào'}</span>
              </div>
            </ItemContent>
            <ItemActions>
              <Button variant="link" className="px-2" aria-label={`Mở bài ${lesson.title}`} onClick={() => navigate(`/learn/${lesson.id}`, { state: createLessonNavigationState(location) })}>Mở</Button>
              <SaveButton saved title={lesson.title} onToggle={() => toggleReview(lesson.id)}/>
            </ItemActions>
          </Item>;
        })}</ItemGroup> : complete && <Empty className="border border-dashed bg-card">
          <EmptyHeader><EmptyTitle>Không có mục nào ở đây</EmptyTitle><EmptyDescription>Thử chọn nhóm khác hoặc đổi bộ lọc.</EmptyDescription></EmptyHeader>
        </Empty>}
      </TabsContent>
    </Tabs>
  </div>;
}
