import type { ListeningMaterial } from './listening';

export function ListeningTranscript({ transcript }: Pick<ListeningMaterial, 'transcript'>) {
  return <dl className="listening-transcript">
    {transcript.map(({ speaker, text }, index) => <div key={index}>
      <dt lang="ja">{speaker}</dt>
      <dd lang="ja">{text}</dd>
    </div>)}
  </dl>;
}
