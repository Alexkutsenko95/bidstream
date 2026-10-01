/**
 * One key per bid *intent*, not per request. If the connection drops after
 * the server accepted the bid but before the answer arrived, pressing the
 * button again resends the same key and the server returns the original
 * bid instead of placing a second one.
 */
export class IdempotencyKey {
  private current: string | null = null;

  get(): string {
    this.current ??= crypto.randomUUID();
    return this.current;
  }

  /** The server gave a definite answer; the next bid is a new intent. */
  settle(): void {
    this.current = null;
  }
}
