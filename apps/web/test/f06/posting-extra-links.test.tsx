import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/lib/api";
import { profile } from "../components/profile-fixture";
import { shellApi } from "../f03/shell-api";
import { renderApp } from "../router-helpers";
import { posting } from "./fixtures";

const link = (id: string, url: string) => ({
  id,
  postingId: "v1",
  url,
  createdAt: "2026-11-23T12:00:00.000Z",
});

function api(overrides: Record<string, unknown> = {}) {
  return {
    ...shellApi,
    listProfiles: async () => ({ profiles: [profile("p1", { isActive: true, name: "Eng" })] }),
    getProfile: async (id: string) => profile(id, { name: "Eng" }),
    listNotifications: async () => ({ notifications: [], unresolved: 0 }),
    listIngestions: async () => ({ runs: [] }),
    listChatSessions: async () => ({ sessions: [] }),
    listPendingNotes: async () => ({ notes: [] }),
    listPostingAnalyses: async () => ({ analyses: [] }),
    listDocuments: async () => ({ documents: [] }),
    getPosting: vi.fn(async (id: string) => ({
      posting: posting(id, { postingUrl: "https://www.linkedin.com/jobs/view/1234567" }),
      contacts: [],
      notes: [],
      links: [link("l1", "https://acme.gupy.io/jobs/42")],
      duplicates: [],
    })),
    addPostingLink: vi.fn(async () => ({ link: link("l2", "https://x.example/2") })),
    deletePostingLink: vi.fn(async () => null),
    ...overrides,
  };
}

/**
 * Vários links na vaga (pedido do dono 2026-11-23): o link salvo às vezes é o do LinkedIn e a candidatura é em outro
 * site; a página lista o principal e os extras, adiciona e remove.
 */
describe("Página da vaga · links", () => {
  it("lista o principal e os extras, adiciona e remove", async () => {
    const a = api();
    renderApp({ api: a as never, initialUrl: "/vagas/v1" });
    const card = await screen.findByRole("region", { name: "Links da vaga" });
    expect(within(card).getByRole("link", { name: /linkedin\.com/ })).toHaveAttribute(
      "href",
      "https://www.linkedin.com/jobs/view/1234567",
    );
    expect(within(card).getByRole("link", { name: /acme\.gupy\.io/ })).toHaveAttribute(
      "target",
      "_blank",
    );
    await userEvent.type(
      within(card).getByRole("textbox", { name: "Novo link" }),
      "https://x.example/2",
    );
    await userEvent.click(within(card).getByRole("button", { name: "Adicionar link" }));
    expect(a.addPostingLink).toHaveBeenCalledWith("v1", "https://x.example/2");
    await userEvent.click(
      within(card).getByRole("button", { name: "Remover o link https://acme.gupy.io/jobs/42" }),
    );
    expect(a.deletePostingLink).toHaveBeenCalledWith("v1", "l1");
  });

  it("link que já está em outra vaga: avisa e oferece abrir a outra", async () => {
    const a = api({
      addPostingLink: vi.fn(async () => {
        throw new ApiError(409, "link_in_use", "Este link já está em outra vaga salva.", {
          postingId: "v9",
        });
      }),
    });
    renderApp({ api: a as never, initialUrl: "/vagas/v1" });
    const card = await screen.findByRole("region", { name: "Links da vaga" });
    await userEvent.type(
      within(card).getByRole("textbox", { name: "Novo link" }),
      "https://o.example",
    );
    await userEvent.click(within(card).getByRole("button", { name: "Adicionar link" }));
    await waitFor(() =>
      expect(within(card).getByText(/já está em outra vaga salva/)).toBeInTheDocument(),
    );
    expect(within(card).getByRole("link", { name: "Abrir a outra vaga" })).toHaveAttribute(
      "href",
      "/vagas/v9",
    );
  });
});
