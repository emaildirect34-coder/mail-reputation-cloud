import { it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import {
  cakeDay,
  parseCakeSummary,
  parseCakeDays,
  parseCakeCampaign,
  approvedCakeLink,
  fillSponsorMacros,
  extractCreativeZip,
  decodeCreative,
  creativeDownloadUrl,
  reportingTotals,
  cakeOfferReady,
  creativeRedirectUrl,
  extractCreativeBundle,
  creativeImageMime,
} from "@/lib/cake-reporting";
it("reads real Cake daily revenues in cents and US date format", () => {
  expect(cakeDay("12/11/2026")).toBe("2026-12-11");
  const xml =
    "<ArrayOfDay><Day><date>12/11/2026</date><clicks>41</clicks><conversions>1</conversions><revenue>52.000000</revenue></Day></ArrayOfDay>";
  expect(parseCakeDays(xml, "2026-12-01", "2026-12-12")).toEqual([
    { date: "2026-12-11", clicks: 41, conversions: 1, revenue: 5200 },
  ]);
  expect(() => parseCakeDays(xml, "2026-12-12", "2026-12-12")).toThrow();
  expect(() => cakeDay("02/30/2026")).toThrow();
});
it("rejects invalid reporting XML, amounts and duplicates", () => {
  expect(parseCakeSummary("<ArrayOfCampaign/>")).toEqual([]);
  expect(() => parseCakeSummary("<Error>private data</Error>")).toThrow();
  expect(() => parseCakeSummary("<!DOCTYPE x><ArrayOfCampaign/>")).toThrow();
  expect(() =>
    parseCakeDays(
      "<ArrayOfDay><Day><date>12/11/2026</date><clicks>-1</clicks><conversions>0</conversions><revenue>2</revenue></Day></ArrayOfDay>",
      "2026-12-01",
      "2026-12-12",
    ),
  ).toThrow();
});
it("keeps approved affiliate identifiers and resolves all requested macros safely", () => {
  const link = approvedCakeLink(
    "https://track.example/click?c=950487&a=11481",
    "[sponsor]&s2=[offer]-[campaign]&s3=[list]-[email]-[interface]",
  );
  expect(new URL(link).searchParams.get("c")).toBe("950487");
  expect(new URL(link).searchParams.get("s1")).toBe("{click_id}");
  const target = fillSponsorMacros(link, {
    offer: "9760",
    campaign: "campaign-1",
    list: "list-1",
    email: "a+test@example.org",
    interface: "pool-1",
    sponsor: "cx3",
  });
  expect(new URL(target).searchParams.get("s2")).toBe("9760-campaign-1");
  expect(new URL(target).searchParams.get("s3")).toBe("list-1-a+test@example.org-pool-1");
  expect(
    new URL(
      fillSponsorMacros("https://example.org/?s=[sponsor]", {
        offer: "",
        campaign: "",
        list: "",
        email: "",
        interface: "",
        sponsor: "a&admin=true",
      }),
    ).searchParams.has("admin"),
  ).toBe(false);
  expect(() => approvedCakeLink("javascript:alert(1)", "")).toThrow();
});
it("decodes UTF16 ZIP creatives and rejects untrusted downloads and archive bombs", () => {
  const html = "<html><body>Créatif</body></html>";
  const utf16 = new Uint8Array(2 + html.length * 2);
  utf16[0] = 255;
  utf16[1] = 254;
  for (let i = 0; i < html.length; i++) {
    utf16[2 + i * 2] = html.charCodeAt(i) & 255;
    utf16[3 + i * 2] = html.charCodeAt(i) >> 8;
  }
  expect(decodeCreative(utf16)).toBe(html);
  expect(extractCreativeZip(zipSync({ "creative.html": utf16 }))).toBe(html);
  expect(() =>
    extractCreativeZip(zipSync({ "bomb.html": strToU8("<html>" + "a".repeat(500000)) })),
  ).toThrow();
  expect(() => creativeDownloadUrl("https://evil.example/dc.ashx")).toThrow();
  expect(creativeDownloadUrl("http://publisher.cx3ads.com/dc.ashx").protocol).toBe("https:");
});
it("reads approved campaign subjects without assuming every catalog offer is usable", () => {
  const c = parseCakeCampaign(
    "<Campaign><offer_id>9760</offer_id><offer_contract_id>2</offer_contract_id><campaign_id>950487</campaign_id><subject_lines><string>Bonjour</string></subject_lines><from_lines><string>Équipe</string></from_lines></Campaign>",
  );
  expect(c.subject_lines).toEqual(["Bonjour"]);
  expect(c.from_lines).toEqual(["Équipe"]);
  const ready = {
    cake_campaign_id: "950487",
    email_allowed: true,
    html: "<html></html>",
    tracking_url: "https://example.org",
  };
  expect(cakeOfferReady(ready)).toBe(true);
  expect(cakeOfferReady({ ...ready, email_allowed: false })).toBe(false);
  expect(cakeOfferReady({ ...ready, cake_campaign_id: null })).toBe(false);
  expect(cakeOfferReady({ ...ready, html: "" })).toBe(false);
});
it("computes conversion rate from counted conversions and never invents payment state", () => {
  const totals = reportingTotals([
    { clicks: 440, conversions: 3, revenue_cents: 15600 },
    { clicks: 183, conversions: 0, revenue_cents: 0 },
  ]);
  expect(totals.revenue).toBe(15600);
  expect(totals.clicks).toBe(623);
  expect(totals.conversionRate).toBeCloseTo((3 / 623) * 100);
  expect(totals).not.toHaveProperty("paid");
  expect(reportingTotals([]).epc).toBeNull();
});

it("follows only the reviewed Cake CDN redirect over HTTPS", () => {
  const base = new URL("https://publisher.cx3ads.com/affiliates/dc.ashx");
  expect(
    creativeRedirectUrl("https://us1-us2.ckcdnassets.com/creativepacks/423/kit.zip", base).hostname,
  ).toBe("us1-us2.ckcdnassets.com");
  expect(
    creativeRedirectUrl("http://us1-us2.ckcdnassets.com/creativepacks/423/kit.zip", base).protocol,
  ).toBe("https:");
  for (const url of [
    "https://evil.example/kit.zip",
    "https://us1-us2.ckcdnassets.com/private/kit.zip",
  ])
    expect(() => creativeRedirectUrl(url, base)).toThrow();
});

it("preserves relative raster images inside bounded creative bundles", () => {
  const image = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const kit = extractCreativeBundle(
    zipSync({
      "kit/index.html": strToU8('<html><img src="image.png"></html>'),
      "kit/image.png": image,
    }),
  );
  expect(kit.htmlName).toBe("kit/index.html");
  expect(kit.files.get("kit/image.png")).toEqual(image);
  expect(creativeImageMime(image)).toBe("image/png");
  expect(() => creativeImageMime(strToU8("<svg></svg>"))).toThrow();
});
