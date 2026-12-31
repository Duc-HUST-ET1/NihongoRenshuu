import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { ButtonLink } from '@/components/button-link';
import { EmptyState, Heading } from '@/components/page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { lessonSkills } from './data';
import type { LessonSummary } from './learningApi';
import { CatalogStatus, useLessonCatalog } from './lessonCatalog';
import { createLessonNavigationState } from './lessonNavigation';
import { readLibraryFilters, resetLibraryFilters, updateLibraryFilters, type LibraryLesson } from './libraryFilters';
import type { Prefs } from './prefs';
import { SaveButton } from './SaveButton';

const wide = () => window.matchMedia('(min-width: 761px)');

function LessonCard({ lesson, saved, onSave }: { lesson: LibraryLesson; saved: boolean; onSave: () => void }) {
  const location = useLocation();
  const sentence = ['Ngữ pháp', 'Nghe hiểu', 'Đọc hiểu'].includes(lesson.skill);
  const summary: LessonSummary | undefined = lesson.source === 'api' ? lesson : undefined;
  return <Card data-part="lesson-card" className="gap-0 transition-shadow hover:shadow-md">
    <CardContent className="flex grow flex-col">
      <div data-part="lesson-meta" className="flex flex-wrap items-center gap-1.5">
        <Badge variant="secondary">{lesson.skill}</Badge>
        {lesson.questionCount > 0 && <Badge variant="outline" data-part="lesson-practice-label">Có bài luyện</Badge>}
        <span className="ml-auto text-xs font-semibold text-muted-foreground">{lesson.level}</span>
      </div>
      <p lang="ja" className={cn('my-5 line-clamp-2 min-h-16 content-center font-jp leading-snug text-primary', sentence ? 'text-[22px]' : 'text-[40px]')}>
        {lesson.skill === 'Ngữ pháp' ? lesson.title : lesson.japanese}</p>
      <h3 className="text-base font-bold">{lesson.title}</h3>
      <p className="mt-1 text-muted-foreground">{lesson.meaning}</p>
    </CardContent>
    <CardFooter className="mt-4 justify-between bg-transparent py-2.5">
      <ButtonLink variant="link" to={`/learn/${encodeURIComponent(lesson.id)}`} state={createLessonNavigationState(location, summary)}
        aria-label={`Bắt đầu bài ${lesson.title}`}>Bắt đầu <ChevronRight aria-hidden="true"/></ButtonLink>
      <SaveButton saved={saved} title={lesson.title} onToggle={onSave}/>
    </CardFooter>
  </Card>;
}

export default function LibraryPage({ prefs, toggleReview }: { prefs: Prefs; toggleReview: (id: string) => void }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { lessons, learning: { state: learningState }, listening: { state: listeningState } } = useLessonCatalog();
  const topics = new Set(lessons.map(lesson => lesson.topic));
  const requestedTopic = searchParams.get('topic');
  if ((learningState.status !== 'ready' || listeningState.status !== 'ready') && requestedTopic && requestedTopic !== 'Tất cả') topics.add(requestedTopic);
  const { level, skill, topic, status, query, practice } = readLibraryFilters(searchParams, prefs.level, [...topics]);
  const showCatalogStatus = level === 'N5' || level === 'Tất cả';
  const showLearningStatus = showCatalogStatus && learningState.status !== 'ready';
  const showListeningStatus = showCatalogStatus && (skill === 'Tất cả' || skill === 'Nghe hiểu') && listeningState.status !== 'ready';
  const [extraOpen, setExtraOpen] = useState(() => wide().matches);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const desktop = wide();
    const onChange = () => setExtraOpen(desktop.matches);
    desktop.addEventListener('change', onChange);
    return () => desktop.removeEventListener('change', onChange);
  }, []);
  const setFilter = (key: 'q' | 'level' | 'skill' | 'topic' | 'status' | 'practice', value: string) => {
    // A second input can arrive after navigation updates the URL but before React renders it.
    setSearchParams(updateLibraryFilters(new URLSearchParams(window.location.search), { [key]: value }), { replace: true });
  };
  const resetFilters = (allLevels = false) => {
    setSearchParams(resetLibraryFilters(new URLSearchParams(window.location.search), allLevels), { replace: true });
    setExtraOpen(wide().matches);
  };
  const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase('vi').trim();
  const search = normalize(query);
  const filtered = lessons.filter(lesson => (level === 'Tất cả' || lesson.level === level)
    && (skill === 'Tất cả' || lesson.skill === skill) && (topic === 'Tất cả' || lesson.topic === topic)
    && (status === 'Tất cả' || (status === 'Đã học') === prefs.learned.includes(lesson.id))
    && (!practice || lesson.questionCount > 0)
    && normalize([lesson.title, lesson.topic, lesson.japanese, lesson.reading, lesson.meaning].join(' ')).includes(search));
  const activeExtra = Number(topic !== 'Tất cả') + Number(status !== 'Tất cả');
  const context = [skill !== 'Tất cả' ? `Kỹ năng: ${skill}` : '', topic !== 'Tất cả' ? `Chủ đề: ${topic}` : '',
    status !== 'Tất cả' ? `Trạng thái: ${status}` : '', search ? `Tìm: “${query.trim()}”` : ''].filter(Boolean).join(' · ');
  const field = 'grid content-start gap-2 text-sm font-semibold';
  const select = (key: 'level' | 'skill' | 'topic' | 'status', label: string, value: string, options: readonly string[]) =>
    <label htmlFor={`library-${key}`} className={field}>{label}
      <NativeSelect id={`library-${key}`} value={value} onChange={event => setFilter(key, event.target.value)}>
        {['Tất cả', ...options].map(option => <NativeSelectOption key={option}>{option}</NativeSelectOption>)}
      </NativeSelect></label>;

  return <div data-part="library-page">
    <Heading eyebrow="THƯ VIỆN HỌC TẬP" title="Học theo cách của bạn" sub="Chọn nội dung phù hợp với mục tiêu hôm nay."/>
    <Card role="region" aria-label="Lọc bài học"><CardContent className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-[2fr_1fr_1fr]">
        <label htmlFor="library-search" className={cn(field, 'col-span-2 md:col-span-1')}>Tìm bài học
          <span className="relative">
            <Search className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" aria-hidden="true"/>
            <Input id="library-search" ref={searchInput} type="search" className="pl-9 font-normal" placeholder="Tiêu đề, chữ Nhật, cách đọc…" value={query} onChange={event => setFilter('q', event.target.value)}/>
          </span></label>
        {select('level', 'Cấp độ bài học', level, ['N5', 'N4', 'N3', 'N2', 'N1'])}
        {select('skill', 'Kỹ năng', skill, lessonSkills)}
      </div>
      <div id="library-extra-filters" hidden={!extraOpen} className="grid grid-cols-2 gap-4 [[hidden]]:hidden">
        {select('topic', 'Chủ đề', topic, [...topics])}
        {select('status', 'Trạng thái', status, ['Đã học', 'Chưa học'])}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <label data-part="library-practice-filter" className="flex min-h-11 items-center gap-2.5 text-sm font-semibold"><Checkbox checked={practice} onCheckedChange={checked => setFilter('practice', checked ? '1' : '')}/>Có bài luyện</label>
        <Button variant="link" aria-expanded={extraOpen} aria-controls="library-extra-filters" onClick={() => setExtraOpen(!extraOpen)}>
          {extraOpen ? 'Thu gọn bộ lọc' : 'Chủ đề & trạng thái'}{activeExtra > 0 ? ` (${activeExtra} đang lọc)` : ''}
          <ChevronDown className={cn('transition-transform', extraOpen && 'rotate-180')} aria-hidden="true"/></Button>
      </div>
    </CardContent></Card>

    <div data-part="library-results-toolbar" className="my-4 flex items-center justify-between gap-4">
      <p data-part="result-count" role="status" className="font-semibold">{filtered.length} bài {level === 'Tất cả' ? 'ở tất cả cấp độ' : level}
        {context && <span className="ml-3 text-sm font-normal text-muted-foreground">{context}</span>}</p>
      <Button variant="link" data-part="library-reset" onClick={() => resetFilters()}>Xóa bộ lọc</Button>
    </div>
    <CatalogStatus learning={showLearningStatus} listening={showListeningStatus}/>
    {filtered.length ? <div data-part="library-grid" className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))]">
      {filtered.map(lesson => <LessonCard key={lesson.id} lesson={lesson} saved={prefs.review.includes(lesson.id)} onSave={() => toggleReview(lesson.id)}/>)}</div>
      : !showLearningStatus && !showListeningStatus && <div data-part="library-empty"><EmptyState title="Không tìm thấy bài học phù hợp" action={<>
        <Button onClick={() => resetFilters(true)}>Xem tất cả bài học</Button>
        <Button variant="outline" onClick={() => { searchInput.current?.focus(); searchInput.current?.select(); }}>Tìm lại</Button></>}>
        Thử đổi từ khóa hoặc xem toàn bộ bài học mẫu.</EmptyState></div>}
    <p className="mt-8 text-[13px] text-muted-foreground">Thư viện hiện có bài mẫu N5 và N4. Nội dung N3–N1 sẽ được bổ sung sau.</p>
  </div>;
}
