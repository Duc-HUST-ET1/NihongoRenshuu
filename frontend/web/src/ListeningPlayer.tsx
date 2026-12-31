import { useRef, useState, type FocusEvent, type SyntheticEvent } from 'react';
import { Headphones, Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';

function formatAudioTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function keepFocusVisible(event: FocusEvent<HTMLElement>) {
  if (event.currentTarget.matches(':focus-visible')) {
    event.currentTarget.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
}

export function ListeningPlayer({ audioPath }: { audioPath: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<'load' | 'play' | null>(null);

  function resetPlayer(isPlaying = false) {
    setDuration(0);
    setCurrentTime(0);
    setPlaying(isPlaying);
    setError(null);
  }

  function updateTimeline({ currentTarget }: SyntheticEvent<HTMLAudioElement>) {
    const { currentTime, duration } = currentTarget;
    setDuration(Number.isFinite(duration) ? duration : 0);
    setCurrentTime(currentTime);
  }

  function play(audio: HTMLAudioElement) {
    void audio.play().catch((reason: unknown) => {
      // Pausing or reloading a pending play request can abort it normally.
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      setPlaying(false);
      setError(audio.error ? 'load' : 'play');
    });
  }

  function restart(audio: HTMLAudioElement) {
    audio.currentTime = 0;
    setCurrentTime(0);
    play(audio);
  }

  function handlePrimaryAction() {
    const audio = audioRef.current;
    if (!audio) return;
    if (error) {
      resetPlayer();
      audio.load();
    } else if (!audio.paused) {
      audio.pause();
    } else if (audio.ended) {
      restart(audio);
    } else {
      play(audio);
    }
  }

  const ActionIcon = error ? RotateCcw : playing ? Pause : Play;
  const actionLabel = error ? 'Thử lại' : playing ? 'Tạm dừng' : 'Phát';

  return <section data-part="listening-player" aria-label="Trình phát hội thoại" className="grid gap-4 rounded-xl border bg-secondary p-5 text-sm">
    <audio ref={audioRef} src={audioPath} preload="metadata" hidden
      onLoadStart={({ currentTarget }) => resetPlayer(!currentTarget.paused)}
      onLoadedMetadata={updateTimeline} onDurationChange={updateTimeline} onTimeUpdate={updateTimeline}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onError={() => { setPlaying(false); setError('load'); }} />
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="flex items-center gap-2 text-[15px]"><Headphones className="size-4.5 text-primary" aria-hidden="true" /> Hội thoại</strong>
      <span data-part="listening-player-time" className="text-muted-foreground tabular-nums">{formatAudioTime(currentTime)} / {duration ? formatAudioTime(duration) : '—:—'}</span>
    </div>
    <Progress data-part="listening-player-progress" aria-label="Tiến độ phát âm thanh" value={Math.min(currentTime, duration || 1)} max={duration || 1}
      className="[&_[data-slot=progress-indicator]]:transition-none [&_[data-slot=progress-track]]:h-1.5 [&_[data-slot=progress-track]]:bg-primary/20"/>
    <div className="flex flex-wrap gap-2.5">
      <Button type="button" onClick={handlePrimaryAction} onFocus={keepFocusVisible}>
        <ActionIcon aria-hidden="true" /> {actionLabel}
      </Button>
      <Button variant="outline" type="button" disabled={!duration || Boolean(error)}
        onClick={() => { if (audioRef.current) restart(audioRef.current); }} onFocus={keepFocusVisible}>
        <RotateCcw aria-hidden="true" /> Nghe lại
      </Button>
    </div>
    {error ? <p className="font-semibold text-destructive" role="alert">{error === 'load' ? 'Không tải được âm thanh.' : 'Không thể phát âm thanh.'}</p>
      : !duration && <p className="text-muted-foreground" role="status">Đang tải âm thanh…</p>}
    {audioPath === '/audio/n5/l1-cafe.wav' && <a className="w-fit text-[13px] text-primary underline underline-offset-4" href="/audio/n5/l1-cafe-credits.txt"
      target="_blank" rel="noreferrer" onFocus={keepFocusVisible}>Nguồn giọng đọc · CC BY 3.0</a>}
  </section>;
}
