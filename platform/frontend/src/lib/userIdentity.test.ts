import { describe, expect, it } from "vitest";
import { parseUserToken } from "./userIdentity";

describe("parseUserToken", () => {
  it("accepts a valid UUID v4", () => {
    expect(parseUserToken("550e8400-e29b-41d4-a716-446655440000")).toBe(
      "550e8400-e29b-41d4-a716-446655440000",
    );
  });

  it("rejects missing or malformed tokens", () => {
    expect(parseUserToken(null)).toBeNull();
    expect(parseUserToken("")).toBeNull();
    expect(parseUserToken("not-a-uuid")).toBeNull();
    expect(parseUserToken("550e8400-e29b-41d4-a716")).toBeNull();
  });
});
