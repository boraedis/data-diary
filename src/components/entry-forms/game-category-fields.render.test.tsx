// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { GameCategoryFields, type GameCategoryWithSubcategories } from "./game-category-fields";

// The rules every game form relies on (#706): subcategories belong to their
// category, and a value added inline is picked and kept. jsdom: wiring, not
// appearance.

const CATALOG: GameCategoryWithSubcategories[] = [
  { id: 1, name: "Action", subcategories: [{ id: 10, categoryId: 1, name: "Platformer" }] },
  { id: 2, name: "Board", subcategories: [{ id: 20, categoryId: 2, name: "Abstract" }] },
];

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
    Response.json({ id: 99, name: JSON.parse(init.body as string).name })
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function Harness({ category = null, subcategory = null }: { category?: string | null; subcategory?: string | null }) {
  const [categories, setCategories] = useState(CATALOG);
  const [value, setValue] = useState({ category, subcategory });
  return (
    <GameCategoryFields idPrefix="g" categories={categories} onCategoriesChange={setCategories} {...value} onChange={setValue} />
  );
}

const select = (label: string) => screen.getByLabelText<HTMLSelectElement>(label);
const options = (label: string) => within(select(label)).getAllByRole("option").map((o) => o.textContent);
const newButton = (index: number) => screen.getAllByRole<HTMLButtonElement>("button", { name: "+ New" })[index];

function addInline(index: number, name: string) {
  fireEvent.click(newButton(index));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
}

describe("GameCategoryFields", () => {
  it("locks subcategory until a category is chosen, then offers only that category's", () => {
    render(<Harness />);
    expect(select("Subcategory").disabled).toBe(true);
    expect(newButton(1).disabled).toBe(true);
    fireEvent.change(select("Category"), { target: { value: "Board" } });
    expect(select("Subcategory").disabled).toBe(false);
    expect(options("Subcategory")).toEqual(["None", "Abstract"]);
  });

  it("clears subcategory when the category changes", () => {
    render(<Harness category="Action" subcategory="Platformer" />);
    fireEvent.change(select("Category"), { target: { value: "Board" } });
    expect(select("Subcategory").value).toBe("");
  });

  it("still shows saved values that aren't in the catalog", () => {
    render(<Harness category="Arcade" subcategory="Pinball" />);
    expect(select("Category").value).toBe("Arcade");
    expect(select("Subcategory").value).toBe("Pinball");
    expect(select("Subcategory").disabled).toBe(true);
  });

  it("selects a new category, then adds a subcategory under it", async () => {
    render(<Harness />);
    addInline(0, "Card");
    await waitFor(() => expect(select("Category").value).toBe("Card"));
    expect(options("Category")).toEqual(["None", "Action", "Board", "Card"]);

    addInline(1, "Trick-taking");
    await waitFor(() => expect(select("Subcategory").value).toBe("Trick-taking"));
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      "/api/game-categories",
      "/api/game-categories/99/subcategories",
    ]);
    // Offered from the catalog, not just shown as an unlisted value.
    expect(options("Subcategory")).toEqual(["None", "Trick-taking"]);
  });
});
