import { afterEach, expect, it, vi } from "vitest";

async function ironOn(os: string, storedLook?: string) {
  vi.resetModules();
  const stored = new Map(storedLook ? [["growth.app-look", storedLook]] : []);
  vi.stubGlobal("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) });
  vi.doMock("react-native", () => ({ Platform: { OS: os } }));
  return import("./ironTheme");
}
afterEach(() => { vi.doUnmock("react-native"); vi.unstubAllGlobals(); });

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

it("lets a phone choose Classic, which takes effect at the next launch", async () => {
  const theme = await ironOn("android", "classic");
  expect(theme.appLook).toBe("classic");
  expect(theme.isIron).toBe(false);
  expect(theme.iron({ borderRadius: 6 })).toEqual({});
  theme.saveAppLook("iron");
  expect(globalThis.localStorage.getItem("growth.app-look")).toBe("iron");
  expect(theme.isIron).toBe(false);
});

it("defaults phones to Iron and ignores unknown stored values", async () => {
  expect((await ironOn("ios")).isIron).toBe(true);
  expect((await ironOn("android", "neon")).isIron).toBe(true);
});

it("keeps the website Classic whatever was stored", async () => {
  const theme = await ironOn("web", "iron");
  expect(theme.appLook).toBe("classic");
  expect(theme.isIron).toBe(false);
});
