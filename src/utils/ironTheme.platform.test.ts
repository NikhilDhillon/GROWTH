import { afterEach, expect, it, vi } from "vitest";

async function ironOn(os: string) {
  vi.resetModules();
  vi.doMock("react-native", () => ({ Platform: { OS: os } }));
  return import("./ironTheme");
}
afterEach(() => { vi.doUnmock("react-native"); });

it("applies on Android too, with Roboto Condensed weighted by fontWeight", async () => {
  const { isIron, iron, ironFont, ironType } = await ironOn("android");
  expect(isIron).toBe(true);
  expect(iron({ borderRadius: 6 })).toEqual({ borderRadius: 6 });
  expect(ironFont.heavy).toEqual({ fontFamily: "sans-serif-condensed", fontWeight: "700" });
  expect(ironType.button).toMatchObject({ fontFamily: "sans-serif-condensed", fontWeight: "700" });
});

it("names Avenir Next Condensed faces on iOS and never sets a weight with them", async () => {
  const { ironFont, ironType } = await ironOn("ios");
  expect(ironFont.heavy).toEqual({ fontFamily: "AvenirNextCondensed-Heavy", fontWeight: undefined });
  expect(ironType.label.fontWeight).toBeUndefined();
});

it("leaves the web app untouched", async () => {
  const { isIron, iron, ironOr } = await ironOn("web");
  expect(isIron).toBe(false);
  expect(iron({ borderRadius: 6 })).toEqual({});
  expect(ironOr("iron", "web")).toBe("web");
});
