/**
 * Every hit you land in a co-op fight, kept until the server has counted it. Hits travel in order over one line, so the
 * server's own total for you says exactly which ones arrived. After a lost connection the rest are sent again, once.
 */
export interface CoopHit {
  amount: number;
  combo: number;
  isRainbow?: boolean;
  label?: string;
}

export class CoopHitLedger {
  private waiting: CoopHit[] = [];
  private counted = 0;

  /** A new fight, or one you come back to: the server has already counted this much from you. */
  start(counted = 0): void {
    this.waiting = [];
    this.counted = Math.max(0, counted);
  }

  land(hit: CoopHit): void { this.waiting.push(hit); }

  /** The server's total for you. What it has counted is no longer waiting. */
  settle(total: number): void {
    if (!(total > this.counted)) return;
    let arrived = total - this.counted;
    this.counted = total;
    while (this.waiting.length > 0 && arrived > 0) {
      arrived -= this.waiting[0].amount;
      this.waiting.shift();
    }
  }

  /** One of your hits came back from the server. */
  arrived(amount: number): void { this.settle(this.counted + Math.max(0, amount)); }

  /** What the foe has coming from you that the server has not counted yet. */
  get pending(): number { return this.waiting.reduce((sum, hit) => sum + hit.amount, 0); }

  get unsent(): readonly CoopHit[] { return this.waiting; }
}
