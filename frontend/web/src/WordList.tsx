import type { Phrase } from './data';

/** The words a lesson teaches, each with its reading and meaning. */
export function WordList({ words }: { words: Phrase[] }) {
  return <dl data-part="word-list" className="grid gap-x-6 text-left sm:grid-cols-2">
    {words.map(word => <div key={word.jp} className="flex items-baseline justify-between gap-4 border-b py-2.5">
      <dt lang="ja" className="font-jp"><span className="text-lg">{word.jp}</span>
        {word.reading !== word.jp && <span className="block text-sm text-primary">{word.reading}</span>}</dt>
      <dd className="text-right text-muted-foreground">{word.vi}</dd>
    </div>)}
  </dl>;
}
