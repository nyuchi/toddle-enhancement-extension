/**
 * "Stay in touch": an opt-in email sign-up, on the welcome page and the
 * settings page's About section (owner, 2 December 2026).
 *
 * Nothing is sent until the person types their email, ticks the consent
 * box and presses Sign up; then only that email, whether they teach or
 * deploy it for a school, their consent and the version go, to the
 * sign-up's own Formspree form (src/pages/menu/feedback.ts sendSignup).
 * Nothing from Toddle. The owner takes the list into Resend for news and
 * release notes; every email carries an unsubscribe link.
 */
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { version } from "@/lib/extension";

import {
  ROLES,
  type Role,
  SIGNUP_TOPICS,
  type SignupField,
  type Topic,
  checkSignup,
  sendSignup,
} from "../menu/feedback";

export function StayInTouch({ idPrefix }: { idPrefix: string }) {
  const id = (k: string) => `${idPrefix}-${k}`;
  const group = useId();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("teacher");
  /* the extension's own updates chosen to begin with: they are signing up
     from it */
  const [topics, setTopics] = useState<Topic[]>(["extension"]);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<SignupField, string>>>(
    {},
  );
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "sending" }
    | { kind: "sent" }
    | { kind: "failed"; message: string }
  >({ kind: "idle" });
  const emailRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLButtonElement>(null);
  const topicsRef = useRef<HTMLButtonElement>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const checked = checkSignup({ email, role, topics, consent });
    setErrors(checked.errors);
    if (checked.first === "email") return emailRef.current?.focus();
    if (checked.first === "topics") return topicsRef.current?.focus();
    if (checked.first === "consent") return consentRef.current?.focus();
    setState({ kind: "sending" });
    const r = await sendSignup(checked.form, version());
    setState(r.ok ? { kind: "sent" } : { kind: "failed", message: r.message });
  };

  if (state.kind === "sent")
    return (
      <p
        id={id("done")}
        role="status"
        className="max-w-prose text-sm font-semibold text-success"
      >
        Thank you: you are signed up. We will email you the updates you chose,
        and every email has a link to stop them.
      </p>
    );

  return (
    <form
      id={id("form")}
      noValidate
      onSubmit={(e) => void submit(e)}
      className="flex max-w-prose flex-col gap-md text-sm"
      aria-describedby={id("intro")}
    >
      <p id={id("intro")} className="text-muted-foreground">
        Updates by email, a few times a term: choose what you would like. Only
        if you sign up here: the extension never shares who you are.
      </p>

      <div className="flex flex-col gap-xs">
        <label htmlFor={id("email")} className="font-semibold">
          Your email
        </label>
        <Input
          ref={emailRef}
          id={id("email")}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? id("email-error") : undefined}
        />
        {errors.email ? (
          <p id={id("email-error")} className="text-destructive">
            {errors.email}
          </p>
        ) : null}
      </div>

      <fieldset
        className="flex flex-col gap-xs"
        aria-describedby={errors.topics ? id("topics-error") : undefined}
      >
        <legend className="mb-xs font-semibold">Send me</legend>
        {SIGNUP_TOPICS.map((t, i) => (
          <div key={t.id} className="flex items-center gap-sm">
            <Checkbox
              ref={i === 0 ? topicsRef : undefined}
              id={id(`topic-${t.id}`)}
              checked={topics.includes(t.id)}
              onCheckedChange={(v) =>
                setTopics((now) =>
                  v === true
                    ? SIGNUP_TOPICS.map((x) => x.id).filter(
                        (x) => x === t.id || now.includes(x),
                      )
                    : now.filter((x) => x !== t.id),
                )
              }
              className="border-muted-foreground data-[state=checked]:border-switch-on data-[state=checked]:bg-switch-on"
            />
            <label
              htmlFor={id(`topic-${t.id}`)}
              className="inline-flex min-h-6 cursor-pointer items-center"
            >
              {t.label}
            </label>
          </div>
        ))}
        {errors.topics ? (
          <p id={id("topics-error")} className="text-destructive">
            {errors.topics}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-xs">
        <legend className="mb-xs font-semibold">You are</legend>
        <div className="flex flex-wrap gap-x-base gap-y-xs">
          {ROLES.map((r) => (
            <label
              key={r.id}
              className="flex min-h-6 cursor-pointer items-center gap-xs"
            >
              <input
                type="radio"
                name={`${group}-role`}
                value={r.id}
                checked={role === r.id}
                onChange={() => setRole(r.id)}
                className="size-4 accent-[var(--primary)]"
              />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-xs">
        <div className="flex items-start gap-sm">
          <Checkbox
            ref={consentRef}
            id={id("consent")}
            checked={consent}
            onCheckedChange={(v) => setConsent(v === true)}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? id("consent-error") : undefined}
            className="mt-[2px] border-muted-foreground data-[state=checked]:border-switch-on data-[state=checked]:bg-switch-on"
          />
          <label
            htmlFor={id("consent")}
            className="inline-flex min-h-6 cursor-pointer items-center"
          >
            Nyuchi Learning may email me the updates I chose. I can stop them at
            any time.
          </label>
        </div>
        {errors.consent ? (
          <p id={id("consent-error")} className="text-destructive">
            {errors.consent}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-md">
        <Button type="submit" disabled={state.kind === "sending"}>
          {state.kind === "sending" ? "Signing up…" : "Sign up"}
        </Button>
        <p role="status" aria-live="polite" className="text-destructive">
          {state.kind === "failed" ? state.message : ""}
        </p>
      </div>
    </form>
  );
}
