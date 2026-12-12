import { describe, expect, it } from "vitest";
import { sponsorCatalogOffers } from "../lib/sponsor-catalog";

describe("sponsor catalog account scope", () => {
  it("shows only the selected sponsor, even when sponsors share a driver", () => {
    const offers = [
      { id: "one", account_id: "sponsor-a", provider: "cake" },
      { id: "two", account_id: "sponsor-b", provider: "cake" },
    ];
    expect(sponsorCatalogOffers(offers, "sponsor-a").map((o) => o.id)).toEqual(["one"]);
    expect(sponsorCatalogOffers(offers, "sponsor-b").map((o) => o.id)).toEqual(["two"]);
    expect(sponsorCatalogOffers(offers)).toEqual([]);
  });
});
