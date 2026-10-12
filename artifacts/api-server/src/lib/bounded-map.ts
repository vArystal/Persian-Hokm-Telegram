/**
 * Finding #9: the Telegram purchase-request channel tracked message_id ->
 * request code in plain Maps that were never evicted — every notification
 * to an admin and every confirmation to a user added an entry for the
 * process lifetime (slow unbounded memory growth + never-ending retention
 * of stale codes).
 *
 * setBounded keeps the newest CAP entries of a Map by evicting the oldest
 * (insertion-order iteration) once the cap is exceeded. Reply threading
 * only ever targets recent messages, so the cap is effectively lossless.
 */

const DEFAULT_CAP = 500;

export function setBounded<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  cap: number = DEFAULT_CAP,
): void {
  if (map.size >= cap) {
    // Map iteration yields oldest first — drop enough headroom for this set.
    let toEvict = map.size - cap + 1;
    for (const oldestKey of map.keys()) {
      map.delete(oldestKey);
      toEvict -= 1;
      if (toEvict <= 0) break;
    }
  }
  map.set(key, value);
}
