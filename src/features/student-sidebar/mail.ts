/**
 * Email links that work on every computer, and the clipboard.
 *
 * A mailto: link opens whatever the computer has set up for email. Where
 * nothing is (a Chromebook, or Gmail in a tab that was never made Chrome's
 * email handler) Chrome does nothing at all, and the link looks broken. So
 * after a person clicks one of ours, the page is watched for a moment: an
 * email app or a compose tab takes focus or hides the page. If neither
 * happens, the addresses go on the clipboard and the panel says so, which
 * the teacher can act on.
 */
import { mailtoAddresses, noMailAppText } from "./logic";

export const MAIL_WAIT = 1200; // ms an email app has to show up
export const MAIL_NOTE_MS = 7000; // how long the notice stays

/** Put text on the clipboard, on a person's click. The older route is kept
    for where the asynchronous one is refused: it borrows focus, inside our
    own shadow root (`within`), and puts it back. */
export function copyText(text: string, within: Element): Promise<boolean> {
  function legacy(): boolean {
    const root = within.getRootNode() as Document | ShadowRoot;
    const back = root.activeElement as HTMLElement | null;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText =
      "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
    within.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    back?.focus?.();
    return ok;
  }
  try {
    if (navigator.clipboard?.writeText)
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => legacy(),
      );
  } catch {
    /* refused outright: the older route */
  }
  return Promise.resolve(legacy());
}

/** After a person's click on a mailto: link (the link is followed as
    usual): if no email app shows up, copy the addresses and `say` so. A
    script's synthetic click is ignored. */
export function watchMail(
  e: { nativeEvent: Event },
  href: string,
  within: Element,
  say: (text: string) => void,
): void {
  if (!e.nativeEvent.isTrusted) return;
  const to = mailtoAddresses(href);
  if (!to.length) return;
  let left = false;
  const gone = () => {
    left = true;
  };
  const hidden = () => {
    if (document.visibilityState === "hidden") left = true;
  };
  window.addEventListener("blur", gone);
  document.addEventListener("visibilitychange", hidden);
  setTimeout(() => {
    window.removeEventListener("blur", gone);
    document.removeEventListener("visibilitychange", hidden);
    if (left || !document.hasFocus()) return;
    copyText(to.join(", "), within).then(
      (ok) => say(noMailAppText(to, ok)),
      () => {
        /* nothing to copy into: the panel stays as it was */
      },
    );
  }, MAIL_WAIT);
}
