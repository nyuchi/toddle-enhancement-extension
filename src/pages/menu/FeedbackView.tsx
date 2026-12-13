/**
 * Feedback, in the menu itself: what works, what does not, what the teacher
 * wishes it did. What is sent, and to where, is feedback.ts.
 */
import { lmsNames } from "@/lms/active";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import {
  MESSAGE_MAX,
  TOPICS,
  checkForm,
  sendFeedback,
  type Field,
  type FieldErrors,
} from "./feedback";
import { LinkButton } from "../shared/LinkButton";

type Status = { text: string; kind: "" | "ok" | "bad" };
const NO_STATUS: Status = { text: "", kind: "" };

export function FeedbackView({
  open,
  version,
  onClose,
}: {
  open: boolean;
  version: string;
  onClose: () => void;
}) {
  const [topic, setTopic] = useState<string>(TOPICS[0]);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>(NO_STATUS);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const thanks = useRef<HTMLHeadingElement>(null);

  /* Opening the form starts it afresh; the thank-you is for one sending. */
  useEffect(() => {
    if (open) setSent(false);
    else setStatus(NO_STATUS);
  }, [open]);

  useEffect(() => {
    if (sent) thanks.current?.focus();
  }, [sent]);

  /* Escape goes back to the menu. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  /* An error clears as soon as its field is being fixed. */
  const editing = (field: Field) => {
    if (!errors[field]) return;
    setErrors((e) => ({ ...e, [field]: undefined }));
    setStatus(NO_STATUS);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const checked = checkForm({ topic, message, email });
    setErrors(checked.errors);
    if (checked.first) {
      document.getElementById(`fb-${checked.first}`)?.focus();
      setStatus({ text: "Please fix the highlighted field.", kind: "bad" });
      return;
    }
    setSending(true);
    setStatus({ text: "Sending your feedback…", kind: "" });
    const result = await sendFeedback(checked.form, version);
    setSending(false);
    if (!result.ok) {
      setStatus({ text: result.message, kind: "bad" });
      return;
    }
    setTopic(TOPICS[0]);
    setMessage("");
    setEmail("");
    setSent(true);
    setStatus({ text: "Thank you. Your feedback was sent.", kind: "ok" });
  };

  return (
    <main
      id="feedback-view"
      aria-labelledby="fb-title"
      hidden={!open}
      className="flex flex-col gap-3 p-4"
    >
      <LinkButton id="back" className="back self-start" onClick={onClose}>
        <span aria-hidden="true">←</span> Back to the menu
      </LinkButton>
      <h1 id="fb-title" tabIndex={-1} className="text-base font-semibold">
        Send feedback
      </h1>
      <p className="-mt-2 text-xs text-muted-foreground">
        What works, what does not, what you wish it did.
      </p>

      <form
        id="fb-form"
        noValidate
        hidden={sent}
        onSubmit={onSubmit}
        className="flex flex-col gap-3 rounded-[var(--r-card)] border border-border-subtle bg-card p-4"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fb-topic">What is it about?</Label>
          <NativeSelect
            id="fb-topic"
            name="topic"
            className="w-full"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          >
            {TOPICS.map((t) => (
              <NativeSelectOption key={t}>{t}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fb-message">Your feedback</Label>
          <Textarea
            id="fb-message"
            name="message"
            rows={2}
            required
            aria-required="true"
            maxLength={MESSAGE_MAX}
            aria-describedby="fb-message-hint fb-message-error"
            aria-invalid={errors.message ? true : undefined}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              editing("message");
            }}
          />
          <p id="fb-message-hint" className="text-xs text-muted-foreground">
            Please leave out student names or anything else about your pupils.
          </p>
          <p
            id="fb-message-error"
            className="text-xs font-semibold text-destructive"
            hidden={!errors.message}
          >
            {errors.message}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="fb-email">
            Your email{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <Input
            id="fb-email"
            name="email"
            type="email"
            autoComplete="email"
            aria-describedby="fb-email-hint fb-email-error"
            aria-invalid={errors.email ? true : undefined}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              editing("email");
            }}
          />
          <p id="fb-email-hint" className="text-xs text-muted-foreground">
            Only if you would like a reply.
          </p>
          <p
            id="fb-email-error"
            className="text-xs font-semibold text-destructive"
            hidden={!errors.email}
          >
            {errors.email}
          </p>
        </div>

        <p id="fb-sent-what" className="text-xs text-muted-foreground">
          Sent to Nyuchi Learning through Formspree: only what you type, and the
          version number. Nothing from {lmsNames()}.
        </p>

        <Button id="fb-send" type="submit" size="sm" disabled={sending}>
          {sending ? "Sending…" : "Send feedback"}
        </Button>
      </form>

      <section
        id="fb-thanks"
        hidden={!sent}
        aria-labelledby="fb-thanks-title"
        className="flex flex-col gap-2 rounded-[var(--r-card)] border border-border-subtle bg-card p-4"
      >
        <h2
          id="fb-thanks-title"
          ref={thanks}
          tabIndex={-1}
          className="font-semibold"
        >
          Thank you
        </h2>
        <p>Your feedback was sent. We read every message.</p>
        <Button
          id="fb-done"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={onClose}
        >
          Back to the menu
        </Button>
      </section>

      <p
        id="fb-status"
        role="status"
        aria-live="polite"
        className={cn(
          "status text-xs",
          status.kind === "ok" && "ok text-success",
          status.kind === "bad" && "bad text-destructive",
        )}
      >
        {status.text}
      </p>
    </main>
  );
}
