export type ListeningMaterial = {
  audioPath: string;
  transcript: { speaker: string; text: string }[];
};

const audioAssetPath = /^\/audio\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:wav|mp3|ogg|m4a|webm)$/i;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

export function isListeningMaterial(value: unknown): value is ListeningMaterial {
  return isRecord(value) && typeof value.audioPath === 'string' && audioAssetPath.test(value.audioPath)
    && Array.isArray(value.transcript) && value.transcript.length > 0
    && value.transcript.every(line => isRecord(line) && isText(line.speaker) && isText(line.text));
}
