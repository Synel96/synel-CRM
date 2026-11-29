import { describe, expect, it } from "vitest";
import { fromFormValues, langKey, toFormValues, validate, type FormField } from "./fields";

const field: FormField = {
  name: "body",
  label: "Szöveg",
  type: "markdown",
  required: true,
  languages: ["hu", "en", "de"],
};

describe("többnyelvű mező", () => {
  it("objektum → nyelvenkénti űrlapértékek → objektum", () => {
    const values = toFormValues({ body: { hu: "Szia", en: "Hi" } }, [field]);
    expect(values).toEqual({ "body@hu": "Szia", "body@en": "Hi", "body@de": "" });
    values[langKey("body", "de")] = "  Hallo ";
    expect(fromFormValues(values, [field]).body).toEqual({ hu: "Szia", en: "Hi", de: "Hallo" });
  });

  it("sima szöveg az első nyelvhez kerül", () => {
    expect(toFormValues({ body: "Régi" }, [field])["body@hu"]).toBe("Régi");
  });

  it("a kötelezőség csak az első nyelvre vonatkozik", () => {
    expect(validate({ "body@hu": "", "body@en": "x" }, [field])).toHaveProperty("body@hu");
    expect(validate({ "body@hu": "x", "body@en": "" }, [field])).toEqual({});
  });
});
