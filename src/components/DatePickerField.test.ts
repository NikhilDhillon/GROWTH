import * as React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ show: false, os: "android" }));
vi.mock("react", async (original) => ({ ...await original<typeof import("react")>(), useState: () => [hooks.show, (value: boolean) => { hooks.show = value; }] }));
vi.mock("react-native", () => ({ useColorScheme: () => "light", Platform: { get OS() { return hooks.os; }, select: (value: any) => value.native }, Modal: "Modal", Pressable: "Pressable", View: "View", StyleSheet: { create: (value: any) => value } }));
vi.mock("@react-native-community/datetimepicker", () => ({ default: "DateTimePicker" }));
vi.mock("lucide-react-native", () => ({ CalendarDays: "CalendarDays" }));
vi.mock("@/components/Text", () => ({ Body: "Body" }));
vi.mock("@/components/BottomSheet", () => ({ BottomSheet: "BottomSheet" }));
import { DatePickerField } from "./DatePickerField";

beforeEach(() => { vi.stubGlobal("React", React); hooks.show = true; hooks.os = "android"; });
afterEach(() => vi.unstubAllGlobals());
function picker(node: any): any {
  if (Array.isArray(node)) return node.map(picker).find(Boolean);
  if (!node || typeof node !== "object" || !node.props) return undefined;
  return node.type === "DateTimePicker" ? node : picker(node.props.children);
}
it("dismissal never turns an invalid recorded date into today's provisional picker value", () => {
  const onChange = vi.fn();
  const selected = picker(DatePickerField({ value: "2026-02-30", onChange }));
  selected.props.onChange({ type: "dismissed" }, selected.props.value);
  expect(onChange).not.toHaveBeenCalled();
});
it("explicit calendar selection can correct an unresolved date", () => {
  const onChange = vi.fn();
  picker(DatePickerField({ value: "", onChange })).props.onChange({ type: "set" }, new Date(2026, 9, 9));
  expect(onChange).toHaveBeenCalledWith("2026-10-09");
});
it("on iOS a sheet calendar opens full width in a modal, caps the date and closes once a day is picked", () => {
  hooks.os = "ios";
  const onChange = vi.fn();
  const tree = DatePickerField({ value: "2026-12-18", onChange, label: "Nutrition date", maximumDate: "2026-12-20", presentation: "sheet" }) as any;
  const modal = tree.props.children.find((child: any) => child?.type === "Modal");
  expect(modal.props.visible).toBe(true);
  expect(modal.props.children.type).toBe("BottomSheet");
  const selected = picker(modal);
  expect(selected.props.maximumDate.getDate()).toBe(20);
  selected.props.onChange({ type: "set" }, new Date(2026, 11, 19));
  expect(onChange).toHaveBeenCalledWith("2026-12-19");
  expect(hooks.show).toBe(false);
});
