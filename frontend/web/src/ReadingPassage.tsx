import { Eyebrow } from '@/components/page';

export function ReadingPassage({ text }: { text: string }) {
  return <section data-part="reading-passage" aria-label="Đoạn đọc" className="grid gap-3 rounded-xl border-l-4 border-primary bg-secondary p-5">
    <Eyebrow aria-hidden="true">ĐOẠN ĐỌC</Eyebrow>
    <p data-part="reading-passage-text" lang="ja" className="font-jp text-lg leading-loose wrap-anywhere whitespace-pre-wrap text-foreground">{text}</p>
  </section>;
}
