import { describe, it, expect } from "vitest";
import {
  tuneEndpoint,
  affiseEndpoint,
  sponsorTrackingLink,
  offerCanActivate,
  importedOfferStatus,
  tuneData,
  tuneRecords,
  tuneOffer,
  parseAffiseOffers,
  tuneReportRows,
} from "../lib/sponsor-drivers";
import { fillSponsorMacros } from "../lib/cake-reporting";
import { accountInput } from "../lib/finance.schemas";
describe("sponsor drivers", () => {
  it("builds TUNE requests only on the official network host", () => {
    expect(tuneEndpoint("network-one").hostname).toBe("network-one.api.hasoffers.com");
    for (const input of ["localhost", "network/evil", "a.b", "x?key=secret"]) {
      if (input === "localhost")
        expect(tuneEndpoint(input).hostname).toBe("localhost.api.hasoffers.com");
      else expect(() => tuneEndpoint(input)).toThrow();
    }
  });
  it("rejects arbitrary private hosts and credentials for Affise", () => {
    expect(affiseEndpoint("https://api-network.affise.com/").origin).toBe(
      "https://api-network.affise.com",
    );
    for (const url of [
      "http://api-network.affise.com",
      "https://127.0.0.1",
      "https://affise.com.evil.test",
      "https://user:pass@api-network.affise.com",
      "https://api-network.affise.com/redirect",
      "https://api-network.affise.com?key=x",
    ])
      expect(() => affiseEndpoint(url)).toThrow();
  });
  it.each(["tune", "affise", "everflow", "cake"])(
    "preserves the affiliate identity and independent click ID for %s",
    (provider) => {
      const link = sponsorTrackingLink(
        "https://track.example/click?affiliate=11481&offer_id=42",
        provider,
      );
      const resolved = fillSponsorMacros(link, {
        offer: "42",
        campaign: "campaign-a",
        list: "list-a",
        email: "alice+tag@example.test&x=1",
        interface: "pool-a",
        sponsor: "account-a",
      });
      expect(new URL(resolved).searchParams.get("affiliate")).toBe("11481");
      expect(resolved).toContain("{click_id}");
      expect(resolved).toContain("campaign-a");
      expect(new URL(resolved).searchParams.has("x")).toBe(false);
    },
  );
  it("rejects preview-like unsafe URLs rather than inventing affiliate links", () => {
    expect(sponsorTrackingLink("http://track.example/click", "tune")).toBe("");
    expect(sponsorTrackingLink("https://user:pass@track.example", "tune")).toBe("");
  });
  const ready = {
    network_approved: true,
    email_allowed: true,
    html: "<html>approved creative</html>",
    tracking_url: "https://track.example/click",
    cake_campaign_id: "approved",
  };
  it.each(["tune", "affise", "everflow", "cake"])(
    "does not activate %s without email, creative and approved link",
    (provider) => {
      expect(offerCanActivate(provider, ready)).toBe(true);
      expect(offerCanActivate(provider, { ...ready, email_allowed: false })).toBe(false);
      expect(offerCanActivate(provider, { ...ready, html: "" })).toBe(false);
      expect(offerCanActivate(provider, { ...ready, tracking_url: "" })).toBe(false);
      if (provider !== "cake")
        expect(offerCanActivate(provider, { ...ready, network_approved: false })).toBe(false);
      else expect(offerCanActivate(provider, { ...ready, cake_campaign_id: null })).toBe(false);
    },
  );
  it("auto-activates only new ready offers and never lifts a chosen pause", () => {
    expect(importedOfferStatus(true, true)).toBe("active");
    expect(importedOfferStatus(false, true)).toBe("paused");
    expect(importedOfferStatus(true, false)).toBe("paused");
    expect(importedOfferStatus(true, true, { status: "paused" })).toBe("paused");
    expect(importedOfferStatus(false, true, { status: "active" })).toBe("paused");
  });
  it("parses TUNE offers and rejects provider failures without exposing echoed secrets", () => {
    expect(
      tuneOffer.parse({
        id: "42",
        name: "Approved offer",
        status: "active",
        payout_type: "cpa_flat",
        default_payout: "52.00",
      }).default_payout,
    ).toBe(52);
    expect(
      tuneRecords({ response: { status: 1, data: { "42": { Offer: { id: "42" } } }, errors: [] } }),
    ).toEqual([{ Offer: { id: "42" } }]);
    expect(() =>
      tuneData({ response: { status: 0, data: null, errors: ["private key echoed"] } }),
    ).toThrow("TUNE a refusé cette opération");
  });
  it("reads Affise affiliate offers, not advertiser destination links", () => {
    const r = parseAffiseOffers({
      status: 1,
      offers: [
        {
          id: 42,
          title: "Offer",
          link: "https://track.example/click?pid=7",
          payments: [{ revenue: 52, currency: "usd", type: "fixed" }],
          sources: [{ title: "Email", allowed: 1 }],
        },
      ],
      pagination: { page: 1, total_count: 1 },
    });
    expect(r.offers[0]?.payments?.[0]?.revenue).toBe(52);
    expect(() => parseAffiseOffers({ status: 0, offers: [] })).toThrow();
  });
  it("uses affiliate payout, not network revenue, and checks report dates", () => {
    const input = {
      response: {
        status: 1,
        data: [
          {
            Stat: {
              date: "2026-12-12",
              offer_id: "42",
              clicks: "10",
              conversions: "2",
              payout: "104.00",
              revenue: "99999",
            },
          },
        ],
      },
    };
    expect(tuneReportRows(input, "2026-12-01", "2026-12-12")[0]?.revenue).toBe(10400);
    expect(() => tuneReportRows(input, "2026-12-13", "2026-12-14")).toThrow();
  });
  it("accepts multiple accounts for each new driver in the existing account schema", () => {
    for (const provider of ["tune", "affise"])
      expect(
        accountInput.parse({
          name: "My sponsor",
          provider,
          networkId: "network",
          autoActivateImports: true,
        }).provider,
      ).toBe(provider);
  });
});
