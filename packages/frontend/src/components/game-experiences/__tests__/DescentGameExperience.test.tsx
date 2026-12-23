/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { afterEach, describe, expect, test } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createAshenGateSim } from "@/components/descent/logic/ashenGateSlice";
import { AUTOSAVE_SLOT, saveSlotKey } from "@/components/descent/logic/sim";
import { DescentGameExperience } from "../DescentGameExperience";

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

interface MountedExperience {
  container: HTMLDivElement;
  root: Root;
}

/**
 * Mounts the Descent entry on its title screen.
 * @param onExit - Library navigation callback
 * @returns The mounted title screen
 */
async function mountExperience(onExit = () => {}): Promise<MountedExperience> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<DescentGameExperience onExit={onExit} />);
  });
  return { container, root };
}

/**
 * Finds a button by its visible label.
 * @param scope - DOM scope to search
 * @param label - Text included by the desired button
 * @returns The matching button
 */
function buttonNamed(scope: ParentNode, label: string): HTMLButtonElement {
  const button = [...scope.querySelectorAll("button")].find((candidate) =>
    candidate.textContent?.includes(label),
  );
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`Missing button: ${label}`);
  }
  return button;
}

describe("DescentGameExperience", () => {
  const initialHref = window.location.href;
  let mounted: MountedExperience | undefined;

  afterEach(async () => {
    window.localStorage.removeItem(saveSlotKey(AUTOSAVE_SLOT));
    window.location.href = initialHref;
    if (!mounted) return;
    const current = mounted;
    mounted = undefined;
    await act(async () => {
      current.root.unmount();
    });
    current.container.remove();
  });

  test("opens on a title screen and returns to the game library", async () => {
    window.localStorage.removeItem(saveSlotKey(AUTOSAVE_SLOT));
    let exits = 0;
    mounted = await mountExperience(() => {
      exits += 1;
    });

    expect(mounted.container.textContent).toContain("Descent");
    expect(mounted.container.textContent).toContain(
      "Build. Cultivate. Survive.",
    );
    expect(
      mounted.container.querySelector('[data-testid="descent-title-artwork"]'),
    ).toBeTruthy();
    expect(mounted.container.textContent).not.toContain("Continue");
    expect(buttonNamed(mounted.container, "Start")).toBeTruthy();
    expect(buttonNamed(mounted.container, "Co-op Multiplayer")).toBeTruthy();
    expect(mounted.container.textContent).not.toContain("Co-op Campaign");
    expect(mounted.container.textContent).not.toContain("Co-op Tutorial");

    await act(async () => {
      buttonNamed(mounted?.container ?? document, "All games").click();
    });
    expect(exits).toBe(1);
  });

  test("starts the self-paced exploration mode from the title screen", async () => {
    mounted = await mountExperience();
    expect(mounted.container.textContent).toContain("Exploration mode");
    expect(mounted.container.textContent).toContain("No timed waves");

    await act(async () => {
      buttonNamed(mounted?.container ?? document, "Exploration mode").click();
    });

    expect(
      mounted.container.querySelector('[data-testid="exploration-panel"]'),
    ).toBeTruthy();
    expect(mounted.container.textContent).toContain("Ashen Scavengers");
    expect(mounted.container.textContent).toContain("fixed camp strength");
  });

  test("restarts an exploration outcome in exploration mode", async () => {
    const saved = createAshenGateSim({
      mode: "exploration",
      seed: 17,
      waterways: false,
    });
    const envelope = JSON.parse(saved.serialize()) as {
      state: {
        paused: boolean;
        meta: { ashenGateSlice: { outcome: string } };
      };
    };
    envelope.state.paused = true;
    envelope.state.meta.ashenGateSlice.outcome = "victory";
    window.localStorage.setItem(
      saveSlotKey(AUTOSAVE_SLOT),
      JSON.stringify(envelope),
    );
    mounted = await mountExperience();

    await act(async () => {
      buttonNamed(mounted?.container ?? document, "Continue").click();
    });
    await act(async () => {
      buttonNamed(mounted?.container ?? document, "Restart").click();
    });

    expect(
      mounted.container.querySelector('[data-testid="exploration-panel"]'),
    ).toBeTruthy();
    expect(
      mounted.container.querySelector('[data-testid="threat-chip"]'),
    ).toBeNull();
  });

  test("offers continue when the Ashen Gate autosave is valid", async () => {
    const saved = createAshenGateSim({ seed: 17 });
    window.localStorage.setItem(saveSlotKey(AUTOSAVE_SLOT), saved.serialize());

    mounted = await mountExperience();

    expect(buttonNamed(mounted.container, "Continue")).toBeTruthy();
    expect(buttonNamed(mounted.container, "New game")).toBeTruthy();
    expect(mounted.container.textContent).not.toContain("autosave");
  });

  test("rejoins multiplayer directly when the URL contains a room code", async () => {
    window.location.href = "https://localhost:3000/descent?room=abc234";

    mounted = await mountExperience();

    expect(
      mounted.container.querySelector('[data-testid="descent-rejoining"]'),
    ).toBeTruthy();
    expect(mounted.container.textContent).toContain("Rejoining room ABC234");

    await act(async () => {
      buttonNamed(
        mounted?.container ?? document,
        "Back to Descent title",
      ).click();
    });

    expect(window.location.search).toBe("");
    expect(
      mounted.container.querySelector('[data-testid="descent-title-artwork"]'),
    ).toBeTruthy();
  });

  test("opens the New Game setup screen to pick map type, difficulty, and starting resources", async () => {
    mounted = await mountExperience();

    await act(async () => {
      buttonNamed(mounted?.container ?? document, "Start").click();
    });

    expect(
      mounted.container.querySelector('[data-testid="descent-setup-screen"]'),
    ).toBeTruthy();
    expect(mounted.container.textContent).toContain("Highland Ridges");
    expect(mounted.container.textContent).toContain("Crown Plateau");
    expect(mounted.container.textContent).toContain("Basalt Flats");

    await act(async () => {
      buttonNamed(mounted?.container ?? document, "Crown Plateau").click();
      buttonNamed(mounted?.container ?? document, "Hard").click();
      buttonNamed(mounted?.container ?? document, "Deathmatch").click();
    });

    expect(mounted.container.textContent).toContain(
      "Crown Plateau·Hard Siege·Deathmatch Resources",
    );

    await act(async () => {
      buttonNamed(mounted?.container ?? document, "Start match").click();
    });

    expect(
      mounted.container.querySelector('[data-testid="descent-setup-screen"]'),
    ).toBeNull();
  });
});
