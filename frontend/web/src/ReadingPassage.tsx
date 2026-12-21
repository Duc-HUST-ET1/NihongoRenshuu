export function ReadingPassage({ text }: { text: string }) {
  return <section className="reading-passage" aria-label="Đoạn đọc">
    <p className="reading-passage-label" aria-hidden="true">Đoạn đọc</p>
    <p className="reading-passage-text" lang="ja">{text}</p>
  </section>;
}
