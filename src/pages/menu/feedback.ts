/**
 * The extension's two forms, and its one connection outside Toddle: the
 * menu's feedback form, and the opt-in "Stay in touch" sign-up (the welcome
 * page and the settings page). Both go to Formspree, each to its own form,
 * only when the person presses Send or Sign up, through postForm below,
 * the one request the extension makes.
 *
 * The feedback form:
 * It goes to the same Formspree form as learning.nyuchi.com/feedback, only
 * when the person presses Send, and carries only what they typed plus the
 * extension's version (and NO_REPLY when they gave no email): no Toddle
 * data, no tab, no licence. A Toddle
 * compatibility report (src/pages/shared/compat.ts) goes the same way, as
 * its message, under its own topic (COMPAT_TOPIC): masked page shapes,
 * never student data, only on a click or with the teacher's opt-in.
 *
 * The sign-up (owner, 2 December 2026): the email the person types, whether
 * they are a teacher or deploy it for a school, their consent (the box
 * they ticked: nothing is sent without it), and the version. Nothing from
 * Toddle. The owner takes the list into Resend for news and release notes.
 *
 * test/closed-loop.test.mjs and the end-to-end suite hold both to that.
 */

export const FEEDBACK_URL = "https://formspree.io/f/xdekjwvj";
export const FEEDBACK_SUBJECT = "Nyuchi Learning feedback";
export const SIGNUP_URL = "https://formspree.io/f/mwlognpj";
export const SIGNUP_SUBJECT = "Toddle Enhancement Extension: stay in touch";
/** Where no email was given (every compatibility report, and feedback left
    without one), Nyuchi's own no-reply address goes in its place: Formspree
    files a submission without an email as spam. It is never a person's
    address. */
export const NO_REPLY = "no-reply@nyuchi.com";
export const MESSAGE_MIN = 3;
export const MESSAGE_MAX = 5000;

/** The website's topics, in its order. */
export const TOPICS = [
  "Toddle Enhancement Extension",
  "An idea for the extension",
  "Something that is not working",
  "This website",
  "Something else",
] as const;

/** A Toddle compatibility report's topic: not one of the form's choices,
    so a report and a person's feedback never look alike
    (src/pages/shared/compat.ts sends it, through sendFeedback below). */
export const COMPAT_TOPIC = "Toddle compatibility report";

export interface FeedbackForm {
  topic: string;
  message: string;
  email: string;
}

export type Field = "message" | "email";
export type FieldErrors = Partial<Record<Field, string>>;

/** A plain check, the same one type="email" makes: something@something. */
export function looksLikeEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/** What the person typed, trimmed and checked: the errors beside each field
    (in the form's order), or the form to send. */
export function checkForm(raw: FeedbackForm): {
  form: FeedbackForm;
  errors: FieldErrors;
  first: Field | null;
} {
  const form = {
    topic: raw.topic,
    message: raw.message.trim(),
    email: raw.email.trim(),
  };
  const errors: FieldErrors = {};
  if (form.message.length < MESSAGE_MIN)
    errors.message = form.message
      ? `Please write a little more: at least ${MESSAGE_MIN} characters.`
      : "Please write your feedback before sending.";
  else if (form.message.length > MESSAGE_MAX)
    errors.message = `Please keep it under ${MESSAGE_MAX} characters.`;
  if (form.email && !looksLikeEmail(form.email))
    errors.email =
      "That email does not look right. Check it, or leave it empty.";
  const first: Field | null = errors.message
    ? "message"
    : errors.email
      ? "email"
      : null;
  return { form, errors, first };
}

/** Exactly the website's fields, plus the version. The email typed, or
    NO_REPLY when none was. Nothing else. */
export function feedbackBody(f: FeedbackForm, version: string): FormData {
  const body = new FormData();
  body.append("_subject", FEEDBACK_SUBJECT);
  body.append("topic", f.topic);
  body.append("message", f.message);
  body.append("email", f.email || NO_REPLY);
  body.append("version", version);
  return body;
}

export type SendResult = { ok: true } | { ok: false; message: string };

export async function sendFeedback(
  f: FeedbackForm,
  version: string,
  fetchImpl?: typeof fetch,
): Promise<SendResult> {
  return postForm(FEEDBACK_URL, feedbackBody(f, version), fetchImpl);
}

/* ---------- the sign-up ---------- */

export type Role = "teacher" | "school";
export const ROLES: readonly { id: Role; label: string }[] = [
  { id: "teacher", label: "I'm a teacher" },
  { id: "school", label: "I deploy it for my school" },
];

/** What a person can sign up to hear about (owner, 2 December 2026). One
    list, so a subscriptions page elsewhere later can take it as it is. */
export type Topic = "extension" | "learning" | "campuspass";
export const SIGNUP_TOPICS: readonly { id: Topic; label: string }[] = [
  { id: "extension", label: "Toddle Enhancement Extension updates" },
  { id: "learning", label: "Nyuchi Learning news" },
  { id: "campuspass", label: "Nyuchi CampusPass updates" },
];

export interface SignupForm {
  email: string;
  role: Role;
  /* at least one */
  topics: readonly Topic[];
  consent: boolean;
}
export type SignupField = "email" | "topics" | "consent";

/** The email and the consent, checked: an email is needed, and nothing
    goes without the box ticked. */
export function checkSignup(raw: SignupForm): {
  form: SignupForm;
  errors: Partial<Record<SignupField, string>>;
  first: SignupField | null;
} {
  const form = { ...raw, email: raw.email.trim() };
  const errors: Partial<Record<SignupField, string>> = {};
  if (!form.email) errors.email = "Please enter your email.";
  else if (!looksLikeEmail(form.email))
    errors.email = "That email does not look right. Please check it.";
  if (!form.topics.length)
    errors.topics = "Please choose at least one kind of update.";
  if (!form.consent)
    errors.consent = "Please tick the box to say we may email you.";
  const first: SignupField | null = errors.email
    ? "email"
    : errors.topics
      ? "topics"
      : errors.consent
        ? "consent"
        : null;
  return { form, errors, first };
}

/** Exactly the sign-up's fields: the email, teacher or school, the
    updates chosen (known ids only, in the list's order), the consent, and
    the version. Nothing else. */
export function signupBody(f: SignupForm, version: string): FormData {
  const body = new FormData();
  body.append("_subject", SIGNUP_SUBJECT);
  body.append("email", f.email);
  body.append("role", f.role === "school" ? "school" : "teacher");
  body.append(
    "topics",
    SIGNUP_TOPICS.filter((t) => f.topics.includes(t.id))
      .map((t) => t.id)
      .join(","),
  );
  body.append("consent", "yes");
  body.append("version", version);
  return body;
}

export async function sendSignup(
  f: SignupForm,
  version: string,
  fetchImpl?: typeof fetch,
): Promise<SendResult> {
  /* never without the consent, whatever called it */
  if (!f.consent)
    return {
      ok: false,
      message: "Please tick the box to say we may email you.",
    };
  if (!f.topics.length)
    return {
      ok: false,
      message: "Please choose at least one kind of update.",
    };
  return postForm(SIGNUP_URL, signupBody(f, version), fetchImpl);
}

/* ---------- the one request ---------- */

/** POST a form to one of the two Formspree forms: the only network request
    the extension makes. */
async function postForm(
  url: typeof FEEDBACK_URL | typeof SIGNUP_URL,
  body: FormData,
  /* the browser's own, unless a test hands in another (the one place
     the extension names it) */
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      body,
      headers: { Accept: "application/json" },
    });
  } catch {
    return {
      ok: false,
      message: "That did not send. You may be offline. Please try again.",
    };
  }
  if (res.ok) return { ok: true };
  const answer: unknown = await res.json().catch(() => ({}));
  const errors = (answer as { errors?: unknown })?.errors;
  const detail = Array.isArray(errors)
    ? errors
        .map((x) => (x as { message?: unknown })?.message)
        .filter((m): m is string => typeof m === "string" && !!m)
        .join(" ")
    : "";
  return {
    ok: false,
    message: detail || "That did not send. Please try again in a moment.",
  };
}
