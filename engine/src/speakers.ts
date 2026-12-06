/**
 * Who is talking, as the room's page shows it. The page is asked a few times a second and only
 * the changes are kept: at this moment these handles were shown as speaking. A line of the
 * transcript takes the handle shown for most of the time it was being said. Nothing is worked
 * out from the sound.
 */
export class Speakers {
  private marks: { t: number; who: string[] }[] = [];

  /** The page now shows these handles as speaking (none: nobody). */
  now(t: number, who: string[]): void {
    this.marks.push({ t, who });
    while (this.marks.length > 2 && this.marks[1].t < t - 300) this.marks.shift();
  }

  clear(): void { this.marks.length = 0; }

  /** The handle shown as speaking for most of t0..t1, or undefined when nobody clearly was. */
  during(t0: number, t1: number): string | undefined {
    if (!this.marks.length) return undefined;
    const from = Math.min(t0, t1 - 0.5), to = Math.max(t1, from + 0.5);
    const share = new Map<string, number>();
    let total = 0;
    for (let x = from; x <= to; x += 0.25) {
      total++;
      let at: { t: number; who: string[] } | undefined;
      for (const m of this.marks) { if (m.t <= x) at = m; else break; }
      if (at) for (const h of at.who) share.set(h, (share.get(h) ?? 0) + 1);
    }
    let best: string | undefined, n = 0, tie = false;
    for (const [h, c] of share) { if (c > n) { best = h; n = c; tie = false; } else if (c === n) tie = true; }
    // a name is put on a line only when one person was shown for a good part of it
    return best && !tie && n >= total * 0.4 ? '@' + best : undefined;
  }
}
