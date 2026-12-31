import { expect, it } from "vitest";
import { plainAuthError } from "@/screens/Auth/authMessages";

it("says what to do about common sign-in errors, without service names", () => {
  expect(plainAuthError("Invalid login credentials")).toMatch(/don't match/);
  expect(plainAuthError("User already registered")).toMatch(/Log in instead/);
  expect(plainAuthError("Network request failed")).toMatch(/connection/);
  expect(plainAuthError("Supabase is not configured.")).not.toMatch(/supabase/i);
  expect(plainAuthError("Password should be at least 6 characters.")).toBe("Password should be at least 6 characters.");
});
