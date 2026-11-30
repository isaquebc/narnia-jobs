import type { PostingLink } from "@narnia-jobs/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useApi } from "../../app/context";
import { NavLink } from "../../components/shell/NavLink";
import { Alert } from "../../components/ui/alert";
import { Button } from "../../components/ui/button";
import { Card, CardTitle } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { postingKeys } from "../../hooks/usePostings";
import { t } from "../../i18n";
import { ApiError } from "../../lib/api";
import { isHttpUrl } from "./PostingsPage";

/**
 * Links da vaga (pedido do dono 2026-11-23): o salvo às vezes é o do LinkedIn e a candidatura é em outro site. O
 * principal (`postingUrl`, editado no formulário) e os extras, que a busca por link também usa (extensão, e-mail,
 * duplicata), para a mesma vaga não ser salva de novo.
 */
export function PostingExtraLinks({
  postingId,
  mainUrl,
  links,
}: {
  postingId: string;
  mainUrl: string | null;
  links: PostingLink[];
}) {
  const api = useApi();
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: postingKeys.all });
  const add = useMutation({
    mutationFn: () => api.addPostingLink(postingId, url.trim()),
    onSuccess: async () => {
      setUrl("");
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (linkId: string) => api.deletePostingLink(postingId, linkId),
    onSuccess: refresh,
  });
  const err = add.error;
  const otherId =
    err instanceof ApiError && err.code === "link_in_use"
      ? ((err.details as { postingId?: string } | undefined)?.postingId ?? null)
      : null;
  return (
    <Card className="flex flex-col gap-3">
      <section aria-label={t("postings.links.title")} className="flex flex-col gap-3">
        <CardTitle className="text-base">{t("postings.links.title")}</CardTitle>
        <p className="text-xs text-muted-fg">{t("postings.links.hint")}</p>
        <ul className="flex flex-col gap-1 text-sm">
          {isHttpUrl(mainUrl) ? (
            <li className="flex items-center gap-2">
              <ExternalLink url={mainUrl as string} />
              <span className="shrink-0 text-xs text-muted-fg">{t("postings.links.main")}</span>
            </li>
          ) : null}
          {links.map((l) => (
            <li key={l.id} className="flex items-center gap-2">
              <ExternalLink url={l.url} />
              <button
                type="button"
                aria-label={t("postings.links.remove", { url: l.url })}
                className="shrink-0 px-1.5 text-muted-fg hover:text-fg"
                disabled={remove.isPending}
                onClick={() => remove.mutate(l.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) add.mutate();
          }}
        >
          <Input
            type="url"
            aria-label={t("postings.links.input")}
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button type="submit" size="sm" disabled={!url.trim() || add.isPending}>
            {t("postings.links.add")}
          </Button>
        </form>
        {err ? (
          <Alert tone="warn" className="flex flex-wrap items-center gap-2">
            <span>{(err as Error).message}</span>
            {otherId ? (
              <NavLink to={`/vagas/${otherId}`} className="font-medium underline">
                {t("postings.links.openOther")}
              </NavLink>
            ) : null}
          </Alert>
        ) : null}
      </section>
    </Card>
  );
}

function ExternalLink({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="min-w-0 flex-1 truncate text-primary underline-offset-4 hover:underline"
    >
      {url}
    </a>
  );
}
