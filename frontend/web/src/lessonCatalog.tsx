import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { sampleLessons, type Lesson } from './data';
import { loadLesson, loadLessonList, loadListeningLessonList, type LessonSummary } from './learningApi';
import { LearningResourceStatus, useLearningResource } from './LearningResource';
import { mergeLibraryLessons, type LibraryLesson } from './libraryFilters';

type CatalogResource = ReturnType<typeof useLearningResource<'N5', LessonSummary[]>>;
type LessonCatalog = {
  lessons: LibraryLesson[];
  learning: CatalogResource;
  listening: CatalogResource;
  loading: boolean;
  complete: boolean;
};

const CatalogContext = createContext<LessonCatalog | null>(null);

// One copy of the lesson list for every page. Each service fails and retries on its own.
export function LessonCatalogProvider({ children }: { children: ReactNode }) {
  const learning = useLearningResource('N5', loadLessonList);
  const listening = useLearningResource('N5', loadListeningLessonList);
  const lessons = useMemo(() => mergeLibraryLessons(
    learning.state.status === 'ready' ? learning.state.data : [],
    listening.state.status === 'ready' ? listening.state.data : [],
  ), [learning.state, listening.state]);
  const states = [learning.state.status, listening.state.status];
  return <CatalogContext.Provider value={{ lessons, learning, listening,
    loading: states.includes('loading'), complete: states.every(status => status === 'ready') }}>
    {children}
  </CatalogContext.Provider>;
}

export function useCatalogLessons(): LessonCatalog {
  const catalog = useContext(CatalogContext);
  if (!catalog) throw new Error('LessonCatalogProvider is missing.');
  return catalog;
}

// For pages built on the catalog: opening one after an outage tries again by itself.
export function useLessonCatalog(): LessonCatalog {
  const catalog = useCatalogLessons();
  useEffect(() => {
    for (const { state, retry } of [catalog.learning, catalog.listening]) if (state.status === 'error') retry();
  }, []);
  return catalog;
}

export function CatalogStatus({ learning = true, listening = true }: { learning?: boolean; listening?: boolean }) {
  const catalog = useCatalogLessons();
  return <>
    {learning && catalog.learning.state.status !== 'ready' && <div data-part="library-catalog-status" className="my-4" data-catalog="learning">
      <LearningResourceStatus resource={catalog.learning} label="danh sách bài học N5"/></div>}
    {listening && catalog.listening.state.status !== 'ready' && <div data-part="library-catalog-status" className="my-4" data-catalog="listening">
      <LearningResourceStatus resource={catalog.listening} label="danh sách bài nghe N5"/></div>}
  </>;
}

// The list carries summaries only; notes, examples, passage and audio belong to the lesson.
export function loadFullLesson(id: string, signal: AbortSignal): Promise<Lesson> {
  const sample = sampleLessons.find(lesson => lesson.id === id);
  return sample ? Promise.resolve(sample) : loadLesson(id, signal);
}
