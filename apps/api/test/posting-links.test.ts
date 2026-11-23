import { afterEach, describe, expect, it } from "vitest";
import { makeTestApp, type TestApp } from "./helpers";

/**
 * Vários links na vaga (pedido do dono 2026-11-23): o link salvo às vezes é o do LinkedIn e a candidatura é em outro
 * site. A página da vaga lista, adiciona e remove os links extras; ligar um formulário de outro site à vaga guarda o
 * link dele.
 */
describe("vaga com vários links · api", () => {
  let t: TestApp | undefined;
  afterEach(() => t?.cleanup());

  const json = (body: unknown) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  it("GET traz os links; POST adiciona (repetido ou o principal = 409; de outra vaga = 409 com ela); DELETE remove", async () => {
    t = makeTestApp();
    const p = t.repos.postings.create({
      title: "Dev",
      postingUrl: "https://www.linkedin.com/jobs/view/1234567",
    });
    const other = t.repos.postings.create({
      title: "Outra",
      postingUrl: "https://outra.example/vaga",
    });
    const add = await t.api(
      `/api/postings/${p.id}/links`,
      json({ url: "https://acme.gupy.io/jobs/42" }),
    );
    expect(add.status).toBe(201);
    const { link } = (await add.json()) as { link: { id: string; url: string } };
    expect(link.url).toBe("https://acme.gupy.io/jobs/42");
    const detail = (await (await t.api(`/api/postings/${p.id}`)).json()) as {
      links: Array<{ id: string }>;
    };
    expect(detail.links.map((x) => x.id)).toEqual([link.id]);
    expect(
      (
        await t.api(
          `/api/postings/${p.id}/links`,
          json({ url: "https://acme.gupy.io/jobs/42?utm_source=x" }),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await t.api(
          `/api/postings/${p.id}/links`,
          json({ url: "https://www.linkedin.com/comm/jobs/view/1234567?trackingId=x" }),
        )
      ).status,
    ).toBe(409);
    const taken = await t.api(
      `/api/postings/${p.id}/links`,
      json({ url: "https://outra.example/vaga" }),
    );
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ error: { code: "link_in_use" } });
    expect(other.id).toBeTruthy();
    expect(
      (await t.api(`/api/postings/${p.id}/links`, json({ url: "javascript:alert(1)" }))).status,
    ).toBe(400);
    const del = await t.api(`/api/postings/${p.id}/links/${link.id}`, { method: "DELETE" });
    expect(del.status).toBe(204);
    expect(t.repos.postings.links(p.id)).toEqual([]);
    expect(
      (await t.api(`/api/postings/${p.id}/links/${link.id}`, { method: "DELETE" })).status,
    ).toBe(404);
  });

  it("ligar um formulário de outro site à vaga guarda o link do formulário na vaga", async () => {
    t = makeTestApp();
    const p = t.repos.postings.create({
      title: "Dev",
      postingUrl: "https://www.linkedin.com/jobs/view/1234567",
    });
    const c = t.repos.extension.createCapture({
      kind: "page",
      url: "https://boards.greenhouse.io/acme/jobs/9",
      title: null,
      payload: {},
      deviceId: null,
    });
    const f = t.repos.applications.create({
      captureId: c.id,
      postingId: null,
      profileId: null,
      url: "https://boards.greenhouse.io/acme/jobs/9#app",
      title: null,
      fields: [],
    });
    const r = await t.api(`/api/applications/${f.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ postingId: p.id }),
    });
    expect(r.status).toBe(200);
    expect(t.repos.postings.links(p.id).map((x) => x.url)).toEqual([
      "https://boards.greenhouse.io/acme/jobs/9#app",
    ]);
  });
});
