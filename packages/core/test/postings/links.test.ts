import { describe, expect, it } from "vitest";
import { createRepos, migrate, openDatabase } from "../../src/db";
import { canonicalUrl } from "../../src/postings/canonical";
import {
  createPostingFromIntake,
  decideDuplicate,
  duplicateCandidate,
  recordDuplicateCheck,
} from "../../src/postings/ingest";
import { seedFixture } from "../../src/testing/profile-fixtures";

function repos() {
  const db = openDatabase(":memory:");
  migrate(db);
  const r = createRepos(db);
  seedFixture(r, "engineer");
  return r;
}

/**
 * Vários links na vaga (pedido do dono 2026-11-23): o link salvo às vezes é o do LinkedIn e a candidatura é em outro
 * site. Os links extras contam como o da vaga na busca por link, para a mesma vaga não ser salva de novo.
 */
describe("vaga com vários links", () => {
  it("adiciona, lista e remove links extras; ignora o principal e o repetido (sem o rastreio)", () => {
    const r = repos();
    const p = r.postings.create({
      title: "Dev",
      postingUrl: "https://www.linkedin.com/jobs/view/1",
    });
    expect(r.postings.addLink(p.id, "https://www.linkedin.com/jobs/view/1?trk=x")).toBeNull();
    const a = r.postings.addLink(p.id, "https://boards.greenhouse.io/acme/jobs/9?utm_source=li");
    expect(a).toMatchObject({ url: "https://boards.greenhouse.io/acme/jobs/9?utm_source=li" });
    expect(r.postings.addLink(p.id, "https://boards.greenhouse.io/acme/jobs/9")).toBeNull();
    expect(r.postings.links(p.id).map((x) => x.id)).toEqual([a?.id]);
    r.postings.removeLink(p.id, a?.id ?? "");
    expect(r.postings.links(p.id)).toEqual([]);
  });

  it("a busca por link acha a vaga pelo link extra; apagar a vaga apaga os links", () => {
    const r = repos();
    const p = r.postings.create({
      title: "Dev",
      postingUrl: "https://www.linkedin.com/jobs/view/1",
    });
    r.postings.addLink(p.id, "https://acme.gupy.io/jobs/42");
    const c = canonicalUrl("https://acme.gupy.io/jobs/42?utm_source=x") ?? "";
    expect(r.postings.findByCanonicalUrl(c).map((x) => x.id)).toEqual([p.id]);
    expect(r.postings.findByCanonicalUrl(c, p.id)).toEqual([]);
    r.postings.remove(p.id);
    expect(r.db.prepare("select count(*) as n from posting_link").get()).toEqual({ n: 0 });
  });

  it("o link de outro site já salvo na vaga torna a nova vaga candidata a duplicata", () => {
    const r = repos();
    const saved = createPostingFromIntake(r, {
      url: "https://www.linkedin.com/jobs/view/1",
      fields: { company: "Acme", title: "Backend" },
    });
    r.postings.addLink(saved.id, "https://acme.gupy.io/jobs/42");
    const incoming = createPostingFromIntake(r, {
      url: "https://acme.gupy.io/jobs/42",
      fields: { company: "Acme Ltda", title: "Pessoa Desenvolvedora" },
    });
    expect(duplicateCandidate(r, incoming.id)?.id).toBe(saved.id);
  });

  it("duplicata decidida: atualizar guarda o link antigo da salva; descartar guarda o link da nova na salva", () => {
    const r = repos();
    const out = { sameJob: true, confidence: 90, differences: [], rationale: "Mesma." };
    const saved = createPostingFromIntake(r, {
      url: "https://www.linkedin.com/jobs/view/1",
      fields: { company: "Itaú", title: "Dev" },
    });
    const a = createPostingFromIntake(r, {
      url: "https://itau.gupy.io/jobs/7",
      fields: { company: "Itaú", title: "Dev" },
    });
    recordDuplicateCheck(r, a.id, saved.id, out);
    decideDuplicate(r, a.id, "update");
    expect(r.postings.get(saved.id)?.postingUrl).toBe("https://itau.gupy.io/jobs/7");
    expect(r.postings.links(saved.id).map((x) => x.url)).toEqual([
      "https://www.linkedin.com/jobs/view/1",
    ]);
    const b = createPostingFromIntake(r, {
      url: "https://empregos.example/itau-dev",
      fields: { company: "Itaú", title: "Dev" },
    });
    recordDuplicateCheck(r, b.id, saved.id, out);
    decideDuplicate(r, b.id, "cancel");
    expect(r.postings.links(saved.id).map((x) => x.url)).toEqual([
      "https://www.linkedin.com/jobs/view/1",
      "https://empregos.example/itau-dev",
    ]);
  });
});
