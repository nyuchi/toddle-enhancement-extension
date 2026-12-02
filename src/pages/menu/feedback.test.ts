// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import {
  FEEDBACK_URL,
  SIGNUP_URL,
  checkForm,
  checkSignup,
  feedbackBody,
  sendFeedback,
  sendSignup,
  signupBody,
} from "./feedback";

const form = (message: string, email = "") => ({
  topic: "An idea for the extension",
  message,
  email,
});

describe("checkForm", () => {
  it("an empty message says so, and is the field to fix", () => {
    const r = checkForm(form("   "));
    expect(r.errors.message).toBe("Please write your feedback before sending.");
    expect(r.first).toBe("message");
  });

  it("too short, too long", () => {
    expect(checkForm(form("hi")).errors.message).toMatch(/at least 3/);
    expect(checkForm(form("x".repeat(5001))).errors.message).toMatch(
      /under 5000/,
    );
  });

  it("an email is optional, but checked when given", () => {
    expect(checkForm(form("Works well")).first).toBeNull();
    const bad = checkForm(form("Works well", "not-an-email"));
    expect(bad.first).toBe("email");
    expect(bad.errors.email).toMatch(/does not look right/);
  });

  it("trims what is sent", () => {
    expect(checkForm(form("  Works well  ", " a@b.co ")).form).toEqual({
      topic: "An idea for the extension",
      message: "Works well",
      email: "a@b.co",
    });
  });
});

describe("feedbackBody", () => {
  it("is the website's fields plus the version, and nothing else", () => {
    const body = feedbackBody(form("Works well"), "0.8.4");
    expect([...body.entries()]).toEqual([
      ["_subject", "Nyuchi Learning feedback"],
      ["topic", "An idea for the extension"],
      ["message", "Works well"],
      ["email", "no-reply@nyuchi.com"],
      ["version", "0.8.4"],
    ]);
    expect(feedbackBody(form("Works", "a@b.co"), "1").get("email")).toBe(
      "a@b.co",
    );
  });
});

describe("sendFeedback", () => {
  it("one POST to the form, asking for JSON", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await sendFeedback(form("Works well"), "1", f)).toEqual({
      ok: true,
    });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(FEEDBACK_URL);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Accept: "application/json" });
  });

  it("says Formspree's own words when it refuses", async () => {
    const f = async () =>
      new Response(JSON.stringify({ errors: [{ message: "Spam." }] }), {
        status: 422,
      });
    expect(await sendFeedback(form("Works well"), "1", f)).toEqual({
      ok: false,
      message: "Spam.",
    });
  });

  it("offline: says so", async () => {
    const f = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect((await sendFeedback(form("Works well"), "1", f)).ok).toBe(false);
  });
});

describe("the sign-up", () => {
  const ok = {
    email: " ana@school.example ",
    role: "school" as const,
    topics: ["campuspass", "extension"] as (
      | "extension"
      | "learning"
      | "campuspass"
    )[],
    consent: true,
  };

  it("needs an email, a real-looking one, and the consent ticked", () => {
    expect(checkSignup({ ...ok, email: "" }).first).toBe("email");
    expect(checkSignup({ ...ok, email: "ana" }).errors.email).toMatch(
      /does not look right/,
    );
    const r = checkSignup({ ...ok, consent: false });
    expect(r.first).toBe("consent");
    expect(r.errors.consent).toMatch(/tick the box/);
    expect(checkSignup({ ...ok, topics: [] }).first).toBe("topics");
    const good = checkSignup(ok);
    expect(good.first).toBe(null);
    expect(good.form.email).toBe("ana@school.example");
  });

  it("sends exactly the email, teacher or school, the consent and the version", () => {
    const b = signupBody({ ...ok, email: "ana@school.example" }, "0.24.0");
    expect([...b.entries()]).toEqual([
      ["_subject", "Toddle Enhancement Extension: stay in touch"],
      ["email", "ana@school.example"],
      ["role", "school"],
      /* the chosen updates, in the list's order */
      ["topics", "extension,campuspass"],
      ["consent", "yes"],
      ["version", "0.24.0"],
    ]);
  });

  it("one POST to the sign-up's own form, not the feedback form", async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response("{}", { status: 200 })),
    );
    const r = await sendSignup(
      { ...ok, email: "ana@school.example" },
      "0.24.0",
      fetchImpl as unknown as typeof fetch,
    );
    expect(r).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(SIGNUP_URL);
    expect(url).not.toBe(FEEDBACK_URL);
    expect(init.method).toBe("POST");
  });

  it("no updates chosen: nothing is sent", async () => {
    const fetchImpl = vi.fn();
    const r = await sendSignup(
      { ...ok, topics: [] },
      "0.24.0",
      fetchImpl as unknown as typeof fetch,
    );
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("without the consent, nothing is sent, whatever called it", async () => {
    const fetchImpl = vi.fn();
    const r = await sendSignup(
      { ...ok, consent: false },
      "0.24.0",
      fetchImpl as unknown as typeof fetch,
    );
    expect(r.ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
