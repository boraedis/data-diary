import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "./db-errors";

const driverError = (code: string) => Object.assign(new Error("driver"), { code });

describe("isUniqueViolation", () => {
  it("finds the code on a wrapped driver error", () => {
    expect(isUniqueViolation(new Error("Failed query: insert…", { cause: driverError("23505") }))).toBe(true);
    expect(isUniqueViolation(driverError("23505"))).toBe(true);
  });

  it("ignores other failures", () => {
    expect(isUniqueViolation(new Error("Failed query", { cause: driverError("23503") }))).toBe(false);
    expect(isUniqueViolation(new Error("duplicate"))).toBe(false);
    expect(isUniqueViolation("23505")).toBe(false);
  });
});
