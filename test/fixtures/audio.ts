import { fileSource, loadAudio } from '../../src/audio.ts';

export async function run(): Promise<void> {
  const track = await loadAudio(fileSource('tune.mp3'));
  console.log(track.at(1), track.onsets, track.state(1));
}
