import { HIT_AT, type Play } from "./ground";

const MURMUR = 0.05;

/** A crowd made of filtered noise, so there is no audio file to download. */
export class CrowdSound {
  private readonly audio = new AudioContext();
  private readonly noise = makeNoise(this.audio);
  private readonly tone = this.audio.createBiquadFilter();
  private readonly volume = this.audio.createGain();
  private readonly master = this.audio.createGain();

  constructor() {
    this.tone.type = "bandpass";
    this.tone.frequency.value = 420;
    this.tone.Q.value = 0.5;
    this.volume.gain.value = 0;
    this.volume.gain.linearRampToValueAtTime(MURMUR, this.audio.currentTime + 0.8);
    const source = this.audio.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.connect(this.tone).connect(this.volume).connect(this.master).connect(this.audio.destination);
    source.start();
  }

  /** Bat on ball, then a roar when it reaches the rope, the stands or a fielder's hands. */
  play(play: Play): void {
    const now = this.audio.currentTime;
    if (play.line.length > 0) this.knock(now + HIT_AT / 1_000);
    if (!play.moment) return;
    const at = now + play.endsAt / 1_000 - 0.25;
    const loudness = { four: 0.32, six: 0.5, out: 0.45 }[play.moment];
    this.volume.gain.setTargetAtTime(loudness, at, 0.12);
    this.volume.gain.setTargetAtTime(MURMUR, at + 1.1, 0.5);
    this.tone.frequency.setTargetAtTime(950, at, 0.15);
    this.tone.frequency.setTargetAtTime(420, at + 1.1, 0.5);
  }

  /** Quieter while the commentator talks, so that a roar does not drown the words. */
  duck(isTalking: boolean): void {
    this.master.gain.setTargetAtTime(isTalking ? 0.35 : 1, this.audio.currentTime, 0.12);
  }

  private knock(at: number): void {
    const source = this.audio.createBufferSource();
    const tone = this.audio.createBiquadFilter();
    const volume = this.audio.createGain();
    source.buffer = this.noise;
    tone.type = "bandpass";
    tone.frequency.value = 1_500;
    tone.Q.value = 3;
    volume.gain.setValueAtTime(1.4, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.07);
    source.connect(tone).connect(volume).connect(this.audio.destination);
    source.start(at, 0, 0.08);
  }

  stop(): void {
    void this.audio.close();
  }
}

/** Three seconds of soft noise. Each value stays close to the last, which removes the hiss. */
function makeNoise(audio: AudioContext): AudioBuffer {
  const buffer = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
  const samples = buffer.getChannelData(0);
  let last = 0;
  for (let index = 0; index < samples.length; index++) {
    last = (last + 0.06 * (Math.random() * 2 - 1)) / 1.02;
    samples[index] = last * 3.5;
  }
  return buffer;
}
