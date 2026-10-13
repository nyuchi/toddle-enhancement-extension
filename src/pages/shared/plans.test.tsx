/* The way to buy: what each licence state is offered (made-up states). */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { PLANS, UPGRADE } from "@/lib/licence";

import { Plans, offer } from "./Plans";

afterEach(cleanup);

describe("offer", () => {
  it("not known yet: nothing, so no wrong offer flashes up", () => {
    expect(offer(null)).toBe("none");
    expect(offer({ ready: false, valid: false })).toBe("none");
  });
  it("no key, or a key that doesn't work: buy", () => {
    expect(offer({ ready: true, valid: false })).toBe("buy");
    expect(offer({ ready: true, valid: false, plan: "org" })).toBe("buy");
  });
  it("an individual licence: upgrade; an organisation licence: nothing", () => {
    expect(offer({ ready: true, valid: true, plan: "individual" })).toBe(
      "upgrade",
    );
    expect(offer({ ready: true, valid: true, plan: "org" })).toBe("none");
  });
  it("the school's licence (Chrome policy), working or not: nothing to buy here", () => {
    expect(
      offer({ ready: true, valid: true, plan: "individual", managed: true }),
    ).toBe("none");
    expect(offer({ ready: true, valid: false, managed: true })).toBe("none");
  });
});

describe("Plans", () => {
  it("no licence: both plans, each to its own checkout in a new tab", () => {
    render(
      <Plans
        plans={PLANS}
        upgrade={UPGRADE}
        state={{ ready: true, valid: false }}
      />,
    );
    const me = screen.getByRole("link", { name: "Buy for yourself" });
    const school = screen.getByRole("link", { name: "Buy for your school" });
    expect(me.getAttribute("href")).toBe(PLANS.individual.url);
    expect(school.getAttribute("href")).toBe(PLANS.org.url);
    for (const a of [me, school]) {
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    }
    expect(screen.getByText("US$5")).toBeTruthy();
    expect(screen.getByText("US$149.99")).toBeTruthy();
    expect(screen.queryByText(UPGRADE.code)).toBeNull();
  });

  it("an individual licence: the upgrade, with the code and the organisation checkout only", () => {
    render(
      <Plans
        plans={PLANS}
        upgrade={UPGRADE}
        state={{ ready: true, valid: true, plan: "individual" }}
      />,
    );
    expect(screen.getByText(UPGRADE.code)).toBeTruthy();
    expect(screen.getByText(/US\$7 off/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Upgrade your school" })
        .getAttribute("href"),
    ).toBe(PLANS.org.url);
    expect(screen.queryByRole("link", { name: "Buy for yourself" })).toBeNull();
  });

  it("an organisation licence: nothing to buy", () => {
    const { container } = render(
      <Plans
        plans={PLANS}
        upgrade={UPGRADE}
        state={{ ready: true, valid: true, plan: "org" }}
      />,
    );
    expect(container.innerHTML).toBe("");
  });
});
