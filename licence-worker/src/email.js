/**
 * The licence email. Plain text first — it is the part that has to work in
 * every client — with a minimal HTML version that puts the key in a box that
 * is easy to select. No tracking pixels and no remote images, in keeping with
 * a product whose whole claim is that it sends nothing anywhere.
 */

const PLAN_NAME = {
  individual: "Individual licence",
  org: "Organisation licence",
};

const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export function licenceEmail({ key, plan, expires }) {
  const name = PLAN_NAME[plan] || "Licence";
  const until = expires.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const steps = [
    "In Chrome, open the Extensions page (the puzzle-piece menu, then Manage extensions).",
    'Find Toddle Enhancement Extension and click "Details", then "Extension options".',
    'Paste the key below into "Licence key" and click Activate.',
  ];
  const orgNote =
    plan === "org"
      ? "This key covers your school's teaching staff. Share it with your teachers, or have your IT team roll the extension out from the Google Admin console. Reply to this email if you would like help with a rollout."
      : "";

  const text = [
    `Thank you for buying the Toddle Enhancement Extension — ${name}.`,
    "",
    "Your licence key:",
    "",
    key,
    "",
    "To activate it:",
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    `It is valid until ${until} and does not renew automatically. The key is checked on your own machine — nothing is sent anywhere.`,
    ...(orgNote ? ["", orgNote] : []),
    "",
    "Hiding student flags is free and always will be; the licence unlocks the gradebook columns and the CSV export.",
    "",
    "Questions? Just reply to this email.",
    "",
    "Nyuchi Learning",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#F3F3F1;font-family:'Noto Sans',Arial,sans-serif;color:#0E0D0C">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  <p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#55514B;margin:0 0 8px">Nyuchi Learning</p>
  <h1 style="font-family:'Noto Serif',Georgia,serif;font-size:24px;line-height:1.25;margin:0 0 16px">Your ${escape(name).toLowerCase()} is ready</h1>
  <p style="font-size:15px;line-height:1.6;margin:0 0 16px">Thank you for buying the Toddle Enhancement Extension. Here is your licence key:</p>
  <div style="background:#fff;border:1px solid #E7E5E0;border-radius:8px;padding:14px 16px;font-family:'JetBrains Mono',Menlo,Consolas,monospace;font-size:13px;line-height:1.5;word-break:break-all;margin:0 0 20px">${escape(key)}</div>
  <p style="font-size:15px;font-weight:600;margin:0 0 8px">To activate it</p>
  <ol style="font-size:15px;line-height:1.6;margin:0 0 16px;padding-left:20px">${steps.map((s) => `<li>${escape(s)}</li>`).join("")}</ol>
  <p style="font-size:15px;line-height:1.6;margin:0 0 16px">Valid until <strong>${escape(until)}</strong>; it does not renew automatically. The key is checked on your own machine — nothing is sent anywhere.</p>
  ${orgNote ? `<p style="font-size:15px;line-height:1.6;margin:0 0 16px">${escape(orgNote)}</p>` : ""}
  <p style="font-size:14px;line-height:1.6;color:#55514B;margin:24px 0 0">Hiding student flags is free and always will be; the licence unlocks the gradebook columns and the CSV export. Questions? Just reply to this email.</p>
</div></body></html>`;

  return {
    subject: `Your Toddle Enhancement Extension licence key`,
    text,
    html,
  };
}
