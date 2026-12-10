import { describe, expect, it } from "vitest";
import { mailHref, telHref } from "./contactLinks";

describe("hívás / e-mail linkek", () => {
  it("telefonszámból tel: link, formázás nélkül", () => {
    expect(telHref("+36 30 555 1234")).toBe("tel:+36305551234");
    expect(telHref("(06-1) 555-0110")).toBe("tel:0615550110");
    expect(telHref("  ")).toBeNull();
    expect(telHref("12")).toBeNull();
    expect(telHref(undefined)).toBeNull();
  });

  it("e-mail címből mailto: link, ha érvényes", () => {
    expect(mailHref(" anna@example.com ")).toBe("mailto:anna@example.com");
    expect(mailHref("anna@example")).toBeNull();
    expect(mailHref("")).toBeNull();
  });
});
