import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every text field in the app has to let go of the keyboard, and whatever the keyboard
 * covers has to stay reachable. These checks read the source of every screen and
 * component, so a new field or list that forgets this fails here instead of on a phone.
 */
const root = path.resolve(__dirname, "..");
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return name.endsWith(".tsx") && !name.endsWith(".test.tsx") ? [full] : [];
  });
}
const files = [...sourceFiles(path.join(root, "src")), path.join(root, "App.tsx")]
  .map((file) => ({ file: path.relative(root, file), source: readFileSync(file, "utf8") }));

/** The opening tag of each <Name …> element, braces and nested JSX in props included. */
function openingTags(source: string, name: string) {
  const tags: string[] = [];
  const pattern = new RegExp(`<${name}\\b`, "g");
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    let depth = 0;
    let end = match.index + match[0].length;
    for (; end < source.length; end++) {
      const char = source[end];
      if (char === "{") depth++;
      else if (char === "}") depth--;
      else if (char === ">" && depth === 0) break;
    }
    tags.push(source.slice(match.index, end + 1).replace(/\s+/g, " "));
  }
  return tags;
}
const elements = (name: string) => files.flatMap(({ file, source }) => openingTags(source, name).map((tag) => ({ file, tag })));
const prop = (tag: string, name: string) => new RegExp(`\\b${name}=(?:"([^"]*)"|\\{)`).exec(tag);
const numeric = (tag: string) => /keyboardType=["{][^"}]*pad|inputMode="(numeric|decimal|tel)"/.test(tag);

describe("keyboard dismissal across the app", () => {
  const inputs = elements("TextInput");
  const scrolls = [...elements("ScrollView"), ...elements("FlatList"), ...elements("SectionList")];

  it("finds the app's text fields and lists", () => {
    expect(inputs.length).toBeGreaterThan(20);
    expect(scrolls.length).toBeGreaterThan(5);
  });

  it("gives every number pad a Done key, since the iOS number pad has no return key", () => {
    const missing = inputs.filter(({ tag }) => numeric(tag) && !prop(tag, "returnKeyType")).map(({ file, tag }) => `${file}: ${tag.slice(0, 120)}`);
    expect(missing).toEqual([]);
  });

  it("lets the return key hide the keyboard on every single-line field", () => {
    const blocked = inputs.filter(({ tag }) => !/\bmultiline\b/.test(tag) && /submitBehavior="(submit|newline)"|blurOnSubmit=\{false\}/.test(tag))
      .map(({ file, tag }) => `${file}: ${tag.slice(0, 120)}`);
    expect(blocked).toEqual([]);
  });

  it("hides the keyboard on a tap outside the fields or a drag in every scrolling list", () => {
    const missing = scrolls.filter(({ tag }) => !/\{\.\.\.keyboard(Scroll|Dismiss)Props\}/.test(tag)).map(({ file, tag }) => `${file}: ${tag.slice(0, 120)}`);
    expect(missing).toEqual([]);
  });

  it("leaves keyboard avoidance to Screen and BottomSheet, so nothing is pushed up twice", () => {
    expect(files.filter(({ source }) => /<KeyboardAvoidingView\b/.test(source)).map(({ file }) => file)).toEqual([]);
  });

  it("does not give sheet lists a fixed height that can push the sheet header off screen", () => {
    const fixed = scrolls.filter(({ tag }) => /maxHeight:\s*windowHeight/.test(tag)).map(({ file }) => file);
    expect(fixed).toEqual([]);
  });

  it("scrolls full screens clear of the keyboard on iOS", () => {
    const screen = files.find(({ file }) => file === path.join("src", "components", "Screen.tsx"))!;
    expect(openingTags(screen.source, "ScrollView")[0]).toContain("{...keyboardScrollProps}");
    const keyboard = readFileSync(path.join(root, "src", "utils", "keyboard.ts"), "utf8");
    expect(keyboard).toMatch(/automaticallyAdjustKeyboardInsets: os\(\) === "ios"/);
  });
});
