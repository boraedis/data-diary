// @vitest-environment jsdom
import { act } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InteractiveScroller } from "./interactive-scroller";

const SERIES = [
  { id: "a", label: "A", points: Array.from({ length: 400 }, (_, i) => ({ x: new Date(2024, 0, 1 + i), y: 50 + (i % 30) })) },
];

/** d3 follows a drag on `event.view`, which jsdom won't accept from vitest's
 * `window` in the constructor. */
function mouse(target: EventTarget, type: string, clientX: number) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY: 20 });
  Object.defineProperty(event, "view", { value: window });
  act(() => void target.dispatchEvent(event));
}

describe("the zoom strip", () => {
  // jsdom has no layout, so this can't compare the selection with the
  // pointer. It checks what made them disagree: a strip replaced mid-drag.
  it("stays in place while a drag changes the range (#722)", () => {
    const { container } = render(<InteractiveScroller series={SERIES} width={800} height={400} initialFocus={null} />);
    const overlay = container.querySelector(".overlay")!;
    const selectionWidth = () => Math.round(Number(container.querySelector(".selection")!.getAttribute("width")));
    const plot = () => container.querySelector("svg")!.innerHTML;
    const before = plot();

    mouse(overlay, "mousedown", 200);
    mouse(window, "mousemove", 300);
    expect(selectionWidth()).toBe(100);
    expect(plot()).not.toBe(before); // the main chart follows live
    mouse(window, "mousemove", 400);
    mouse(window, "mouseup", 400);

    expect(selectionWidth()).toBe(200);
    expect(container.contains(overlay), "strip was rebuilt mid-drag").toBe(true);
  });
});
