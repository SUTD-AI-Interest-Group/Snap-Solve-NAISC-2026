export type TimedFrame<T> = { tMs: number; data: T };
export type TimeRange = { startMs: number; endMs: number };

/**
 * A sliding window of frames. Anything older than `windowMs` is dropped unless
 * it falls inside a pinned range, so memory stays bounded however long the game
 * runs while every highlight keeps its frames.
 */
export class FrameWindow<T> {
  private live: TimedFrame<T>[] = [];
  /** Pinned frames that have aged out of the live window. */
  private kept: TimedFrame<T>[] = [];
  private pins: TimeRange[] = [];

  constructor(private windowMs: number) {}

  push(tMs: number, data: T): void {
    this.live.push({ tMs, data });
    let expired = 0;
    while (this.live[expired].tMs < tMs - this.windowMs) expired++;
    if (expired > 0)
      this.kept.push(...this.live.splice(0, expired).filter((f) => this.isPinned(f)));
  }

  /** Replace the protected ranges, releasing old frames that no longer need it. */
  setPins(pins: TimeRange[]): void {
    this.pins = pins;
    this.kept = this.kept.filter((f) => this.isPinned(f));
  }

  slice({ startMs, endMs }: TimeRange): TimedFrame<T>[] {
    return [...this.kept, ...this.live].filter((f) => f.tMs >= startMs && f.tMs <= endMs);
  }

  clear(): void {
    this.live = [];
    this.kept = [];
    this.pins = [];
  }

  get size(): number {
    return this.kept.length + this.live.length;
  }

  private isPinned(f: TimedFrame<T>): boolean {
    return this.pins.some((p) => f.tMs >= p.startMs && f.tMs <= p.endMs);
  }
}
