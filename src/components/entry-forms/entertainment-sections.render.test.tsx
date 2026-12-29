// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OtherEntertainmentSection } from "./other-entertainment-section";
import { SportsSection, type SportsCatalogEntry } from "./sports-section";

// Day entry's inline adds (#706). jsdom: wiring, not appearance.

afterEach(() => vi.unstubAllGlobals());

const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
const noop = () => {};

function stubCreate(extra: Record<string, unknown> = {}) {
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
    Response.json({ id: 99, ...JSON.parse(init.body as string), ...extra })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const NBA = { id: 1, sportId: 5, name: "NBA", type: "Pro" };
const NCAA = { id: 2, sportId: 5, name: "NCAA", type: "College" };
const SPORT: SportsCatalogEntry = { id: 5, name: "Basketball", isTeamSport: true, leagues: [NBA, NCAA], teams: [] };

function openNewWatch() {
  const props = {
    catalog: [SPORT],
    locationTypes: [],
    onLocationTypeCreated: noop,
    gameTypes: [],
    seasonsByLeague: { 1: [{ id: 1, leagueId: 1, name: "2025-26" }] },
    divisionsByLeague: {},
    leagueTypes: [{ id: 1, name: "Pro" }],
    rows: [],
    onRowsChange: noop,
  };
  const { rerender } = render(<SportsSection {...props} pendingOpen={null} />);
  rerender(<SportsSection {...props} pendingOpen={{ kind: "sports", id: 1, nonce: 1 }} />);
}

const newBeside = (id: string) =>
  [...select(id).closest(".space-y-1\\.5")!.querySelectorAll("button")].find((b) => b.textContent === "+ New")!;

describe("SportsSection", () => {
  it("defaults a new team to the league selected now, not when the form opened", () => {
    openNewWatch();
    fireEvent.change(select("sports-detail-league"), { target: { value: "2" } });
    fireEvent.click(newBeside("sports-detail-home"));
    expect(select("new-team-league").value).toBe("2");
  });

  it("drops the old league's season when a new league is added", async () => {
    stubCreate({ sportId: 5 });
    openNewWatch();
    expect(select("sports-detail-season").value).toBe("2025-26");
    fireEvent.click(newBeside("sports-detail-league"));
    fireEvent.change(document.getElementById("new-league-name")!, { target: { value: "EuroLeague" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(select("sports-detail-league").value).toBe("99"));
    expect(select("sports-detail-season").value).toBe("");
  });

  it("adds a division under the team's league, and sends the team's color", async () => {
    const fetchMock = stubCreate();
    openNewWatch();
    fireEvent.click(newBeside("sports-detail-home"));
    fireEvent.click(newBeside("new-team-division"));
    fireEvent.change(document.getElementById("new-team-division-new-name")!, { target: { value: "East" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[0]);
    await waitFor(() => expect(select("new-team-division").value).toBe("East"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/sports-leagues/1/divisions");

    fireEvent.change(document.getElementById("new-team-name")!, { target: { value: "Hawks" } });
    fireEvent.change(document.getElementById("new-team-color")!, { target: { value: "#ff0000" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toMatchObject({
      leagueId: 1,
      division: "East",
      color: "#ff0000",
    });
  });
});

describe("OtherEntertainmentSection", () => {
  it("can add the first custom kind without leaving the form", async () => {
    stubCreate();
    render(
      <OtherEntertainmentSection
        catalog={[]}
        kinds={[{ id: 1, name: "movie", isSystem: true }]}
        locationTypes={[]}
        onLocationTypeCreated={noop}
        rows={[]}
        onRowsChange={noop}
        pendingOpen={null}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "+ New entertainment" }));
    expect([...select("new-entertainment-kind").options].map((o) => o.text)).toEqual(["— Select kind —"]);
    fireEvent.click(newBeside("new-entertainment-kind"));
    fireEvent.change(document.getElementById("new-entertainment-kind-new-name")!, { target: { value: "Concert" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Add" })[0]);
    await waitFor(() => expect(select("new-entertainment-kind").value).toBe("Concert"));
    fireEvent.change(document.getElementById("new-entertainment-title")!, { target: { value: "Fest" } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add" }).disabled).toBe(false);
  });
});
