import type { ListeningMaterial } from './listening';

export function ListeningTranscript({ transcript }: Pick<ListeningMaterial, 'transcript'>) {
  return <dl data-part="listening-transcript" className="font-jp text-base">
    {transcript.map(({ speaker, text }, index) => <div key={index} className="grid gap-x-4 gap-y-0.5 border-t py-3 sm:grid-cols-[72px_1fr]">
      <dt lang="ja" className="font-semibold text-primary">{speaker}</dt>
      <dd lang="ja" className="wrap-anywhere">{text}</dd>
    </div>)}
  </dl>;
}
