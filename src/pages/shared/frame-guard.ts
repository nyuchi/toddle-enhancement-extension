/**
 * The licence and welcome pages hold a licence key form: they never run
 * inside a frame, so nothing can overlay them or click on them
 * (docs/security-review.md, finding 9). No manifest entry makes any
 * extension page reachable from the web either; this is the second lock.
 */
export function framed(): boolean {
  if (window.top !== window.self) {
    document.documentElement.hidden = true;
    return true;
  }
  return false;
}
