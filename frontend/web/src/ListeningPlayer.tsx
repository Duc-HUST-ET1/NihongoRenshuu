import { useRef, useState, type FocusEvent, type SyntheticEvent } from 'react';
import { Headphones, Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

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

  return <section className="listening-player" aria-label="Trình phát hội thoại">
    <audio ref={audioRef} src={audioPath} preload="metadata" hidden
      onLoadStart={({ currentTarget }) => resetPlayer(!currentTarget.paused)}
      onLoadedMetadata={updateTimeline} onDurationChange={updateTimeline} onTimeUpdate={updateTimeline}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onError={() => { setPlaying(false); setError('load'); }} />
    <div className="listening-player-heading">
      <strong><Headphones size={18} aria-hidden="true" /> Hội thoại</strong>
      <span className="listening-player-time">{formatAudioTime(currentTime)} / {duration ? formatAudioTime(duration) : '—:—'}</span>
    </div>
    <progress className="listening-player-progress" aria-label="Tiến độ phát âm thanh" value={currentTime} max={duration || 1} />
    <div className="listening-player-actions">
      <Button type="button" onClick={handlePrimaryAction} onFocus={keepFocusVisible}>
        <ActionIcon size={16} aria-hidden="true" /> {actionLabel}
      </Button>
      <Button variant="outline" type="button" disabled={!duration || Boolean(error)}
        onClick={() => { if (audioRef.current) restart(audioRef.current); }} onFocus={keepFocusVisible}>
        <RotateCcw size={16} aria-hidden="true" /> Nghe lại
      </Button>
    </div>
    {error ? <p className="listening-player-error" role="alert">{error === 'load' ? 'Không tải được âm thanh.' : 'Không thể phát âm thanh.'}</p>
      : !duration && <p className="listening-player-status" role="status">Đang tải âm thanh…</p>}
    {audioPath === '/audio/n5/l1-cafe.wav' && <a className="listening-player-credit" href="/audio/n5/l1-cafe-credits.txt"
      target="_blank" rel="noreferrer" onFocus={keepFocusVisible}>Nguồn giọng đọc · CC BY 3.0</a>}
  </section>;
}
