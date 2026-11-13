import { describe, expect, it } from "vitest";
import { detectCategories, expiryStatus, isAcceptedFile, safeRedirect, validCitationNumbers } from "./docs";

const today = new Date(2026, 10, 13);

describe("expiry status", () => {
  it("is expired for past dates", () => expect(expiryStatus("2026-11-12", today)).toBe("expired"));
  it("is red (soon) within 30 days", () => expect(expiryStatus("2026-12-13", today)).toBe("soon"));
  it("is yellow (upcoming) between 31 and 90 days", () => expect(expiryStatus("2027-01-20", today)).toBe("upcoming"));
  it("is ok beyond 90 days", () => expect(expiryStatus("2027-03-01", today)).toBe("ok"));
});

describe("citations", () => {
  it("drops markers that point to sources that were not provided", () => {
    expect(validCitationNumbers("Expires 2030 [1][7] and [2]", [1, 2, 3])).toEqual([1, 2]);
  });
});

describe("uploads", () => {
  it("accepts pdf, jpg, png, docx with matching extension", () => {
    expect(isAcceptedFile("a.pdf", "application/pdf")).toBe(true);
    expect(isAcceptedFile("a.jpeg", "image/jpeg")).toBe(true);
    expect(isAcceptedFile("a.exe", "application/pdf")).toBe(false);
    expect(isAcceptedFile("a.gif", "image/gif")).toBe(false);
  });
});

describe("retrieval hints", () => {
  it("maps passport questions to the Passport category", () => {
    expect(detectCategories("When does my passport expire?")).toContain("Passport");
  });
});

describe("redirects", () => {
  it("rejects external redirects", () => {
    expect(safeRedirect("//evil.com")).toBe("/dashboard");
    expect(safeRedirect("https://evil.com")).toBe("/dashboard");
    expect(safeRedirect("/invite/abc")).toBe("/invite/abc");
  });
});
