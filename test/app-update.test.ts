import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UPDATE_CHECK_MS, watchForUpdate } from "../src/lib/app-update";

function setup(controlled: boolean) {
  const update = vi.fn(() => Promise.resolve());
  const container = Object.assign(new EventTarget(), { controller: controlled ? {} : null, ready: Promise.resolve({ update }) });
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const onUpdate = vi.fn();
  const stop = watchForUpdate(onUpdate, container, page);
  return { update, container, page, onUpdate, stop };
}

describe("new version notice", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("warns when a new version replaces the one that opened the page", () => {
    const { container, onUpdate } = setup(true);
    expect(onUpdate).not.toHaveBeenCalled();
    container.dispatchEvent(new Event("controllerchange"));
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("stays quiet on the first install and warns on the next version", () => {
    const { container, onUpdate } = setup(false);
    container.dispatchEvent(new Event("controllerchange"));
    expect(onUpdate).not.toHaveBeenCalled();
    container.dispatchEvent(new Event("controllerchange"));
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("looks for a new version every hour and when the panel is visible again", async () => {
    const { page, update } = setup(true);
    await vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS);
    expect(update).toHaveBeenCalledTimes(1);
    page.visibilityState = "hidden";
    page.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(update).toHaveBeenCalledTimes(1);
    page.visibilityState = "visible";
    page.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("ignores a failed check, for example without internet", async () => {
    const { update, onUpdate } = setup(true);
    update.mockRejectedValueOnce(new Error("offline"));
    await vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("stops when the panel closes", async () => {
    const { container, page, update, onUpdate, stop } = setup(true);
    stop();
    container.dispatchEvent(new Event("controllerchange"));
    page.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS);
    expect(onUpdate).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("does nothing where the browser has no service worker", () => {
    expect(() => watchForUpdate(vi.fn(), undefined, new EventTarget() as never)()).not.toThrow();
  });
});
