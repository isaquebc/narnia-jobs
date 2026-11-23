import type { DocumentKind, PreAnalysis } from "@narnia-jobs/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useApi, useTimezone } from "../../app/context";
import { ErrorState } from "../../components/ErrorState";
import { NavLink } from "../../components/shell/NavLink";
import { Alert } from "../../components/ui/alert";
import { Badge } from "../../components/ui/badge";
import { Button, buttonClass } from "../../components/ui/button";
import { Menu } from "../../components/ui/menu";
import { useApplyOptions } from "../../hooks/useJobApplications";
import { postingKeys, usePosting } from "../../hooks/usePostings";
import { useProfiles } from "../../hooks/useProfiles";
import { type TKey, t } from "../../i18n";
import { formatDate } from "../../lib/format";
import { GenerateDialog } from "../documents/GenerateDialog";
import { PostingDocuments } from "../documents/PostingDocuments";
import { ApplyButton } from "../job-applications/ApplyButton";
import { AnalysisCard, PreAnalysisCard } from "./PostingAnalysis";
import { ArchivedPostingBanner, ArchivePostingButton } from "./PostingArchive";
import { PostingAssets } from "./PostingAssets";
import { PostingContactsSummary } from "./PostingContactsSummary";
import { PostingExtraLinks } from "./PostingExtraLinks";
import { PostingForm } from "./PostingForm";
import { ContactsCard, DuplicateDialog, NotesCard } from "./PostingSections";
import { CODERS_BOARD, isHttpUrl, postingWho, statusTone } from "./PostingsPage";

/**
 * Página da vaga (F06 §1.3, M6): duplicata pendente (F06-9), análise do recrutador com validade (F06-10), pré-análise
 * sem tokens, todos os campos editáveis com a origem de cada um, contatos e notas. Link para a vaga oficial (`postingUrl`)
 * junto das ações (2026-10-15). "Gerar" (F05) abre CV ou cover letter, e os documentos da vaga ficam na página;
 * na coluna da pré-análise, antes dela, os assets (CV e carta pequenos) e os contatos recentes (2026-10-19);
 * o alerta de vagas parecidas (mesma empresa e role) só aparece quando existe outra vaga assim (correção 2026-10-15;
 * o de candidatura repetida chega com as candidaturas, F06-11/F07). "Aplicar" (F07 §0-1) cria a candidatura com o CV e a
 * carta travados; com uma ativa, vira "Ver candidatura". "Arquivar vaga" (sem candidatura ativa) pede o motivo do fit
 * ruim; a vaga arquivada mostra o motivo e "Desarquivar".
 */

export function PostingPage({
  postingId,
  noteId,
  generate,
  generateProfileId,
  documentId,
}: {
  postingId: string;
  noteId?: string | undefined;
  /** F05: abre o "Gerar" já no tipo pedido (botão sugerido pelo recrutador). */
  generate?: DocumentKind | undefined;
  generateProfileId?: string | undefined;
  /** F05: documento em destaque (link do aviso ou do chat). */
  documentId?: string | undefined;
}) {
  const api = useApi();
  const tz = useTimezone();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { detail, analyses } = usePosting(postingId);
  // F14-9: abrir a página é interação (a vaga do feed não é arquivada por inatividade) e tira o "nova"; uma vez por
  // vaga aberta, não a cada recarga dos dados
  useEffect(() => {
    void api.markPostingSeen(postingId).catch(() => {});
  }, [api, postingId]);
  const { profiles, active } = useProfiles();
  // F07: com candidatura ativa a vaga não é arquivada (encerra ou arquiva a candidatura antes)
  const applyOptions = useApplyOptions(postingId);
  const [generating, setGenerating] = useState<DocumentKind | null>(generate ?? null);
  const reextract = useMutation({
    mutationFn: () => api.reextractPosting(postingId),
    onSuccess: () => qc.invalidateQueries({ queryKey: postingKeys.all }),
  });
  // separada das iguais no feed (pedido do dono 2026-11-12): juntar de novo
  const rejoin = useMutation({
    mutationFn: () => api.setPostingGroupSplit(postingId, false),
    onSuccess: () => qc.invalidateQueries({ queryKey: postingKeys.all }),
  });
  const remove = useMutation({
    mutationFn: () => api.deletePosting(postingId),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: postingKeys.all });
      void navigate({ to: "/vagas" });
    },
  });
  if (detail.isError) return <ErrorState error={detail.error} />;
  if (!detail.data) return <p className="text-sm text-muted-fg">…</p>;
  const { posting, contacts, notes, links = [], related = [] } = detail.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <NavLink to="/vagas" className="text-xs text-muted-fg underline">
            {t("postings.title")}
          </NavLink>
          <h1 className="text-xl font-semibold">
            {postingWho(posting)}
            {posting.role ? ` - ${t(`postings.role.${posting.role}` as TKey)}` : ""}
          </h1>
          <p className="text-sm text-muted-fg">{posting.title ?? ""}</p>
          {posting.groupSplit ? (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-fg">
              {t("postings.group.splitHint")}
              <Button
                size="sm"
                variant="ghost"
                disabled={rejoin.isPending}
                onClick={() => rejoin.mutate()}
              >
                {t("postings.group.rejoin")}
              </Button>
            </p>
          ) : null}
          {/* vaga do e-mail: quando o e-mail chegou e quando ela foi salva (pedido do dono 2026-11-12) */}
          {posting.source === "email" && posting.sourceRef?.receivedAt ? (
            <p className="text-xs text-muted-fg">
              {t("postings.card.receivedAndSaved", {
                received: formatDate(posting.sourceRef.receivedAt, tz),
                saved: formatDate(posting.createdAt, tz),
              })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone[posting.status]}>
            {t(`postings.status.${posting.status}` as TKey)}
          </Badge>
          {isHttpUrl(posting.postingUrl) ? (
            <a
              href={posting.postingUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "outline", size: "sm" })}
            >
              {t("postings.openOriginal")}
            </a>
          ) : null}
          {/* vaga do e-mail (pedido do dono 2026-11-12): o e-mail no Gmail; a Coders não manda link por vaga, só o
              quadro de vagas dela */}
          {posting.source === "email" && isHttpUrl(posting.sourceRef?.mailUrl ?? null) ? (
            <a
              href={posting.sourceRef?.mailUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "outline", size: "sm" })}
            >
              {t("postings.openMail")}
            </a>
          ) : null}
          {posting.source === "email" &&
          posting.sourceRef?.platform === "coders" &&
          !isHttpUrl(posting.postingUrl) ? (
            <a
              href={CODERS_BOARD}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "outline", size: "sm" })}
            >
              {t("postings.openCodersBoard")}
            </a>
          ) : null}
          {posting.jdText ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={posting.status === "extracting" || reextract.isPending}
              onClick={() => reextract.mutate()}
            >
              {t("postings.reextract")}
            </Button>
          ) : null}
          {posting.archivedAt ? null : (
            <ApplyButton postingId={postingId} onGenerateCv={() => setGenerating("cv")} />
          )}
          <Menu
            label={t("documents.generate")}
            items={(["cv", "cover_letter"] as const).map((k) => ({
              id: k,
              label: t(`documents.menu.${k}`),
              onSelect: () => setGenerating(k),
            }))}
          />
          {posting.archivedAt || applyOptions.data?.activeApplicationId !== null ? null : (
            <ArchivePostingButton postingId={postingId} />
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => window.confirm(t("postings.removeConfirm")) && remove.mutate()}
          >
            {t("postings.remove")}
          </Button>
        </div>
      </div>
      <ArchivedPostingBanner posting={posting} />
      {generating ? (
        <GenerateDialog
          key={generating}
          open
          onOpenChange={(o) => (o ? null : setGenerating(null))}
          kind={generating}
          postingId={postingId}
          profiles={profiles.map((p) => ({ id: p.id, name: p.name }))}
          defaultProfileId={
            generateProfileId ??
            analyses.data?.analyses[0]?.recommendedProfileId ??
            active?.id ??
            null
          }
          recommendedProfileId={analyses.data?.analyses[0]?.recommendedProfileId ?? null}
        />
      ) : null}
      <DuplicateDialog
        posting={posting}
        onDecided={(r) => {
          if (r.removedId === postingId && r.keptId)
            void navigate({ to: `/vagas/${r.keptId}` as string });
          else if (r.removedId === postingId) void navigate({ to: "/vagas" });
        }}
      />
      {related.length > 0 ? (
        <section aria-label={t("postings.related")}>
          <Alert tone="warn" className="flex flex-col gap-1">
            <span>{t("postings.relatedText", { count: related.length })}</span>
            <ul className="flex flex-col gap-0.5 text-sm">
              {related.map((r) => (
                <li key={r.id}>
                  <NavLink to={`/vagas/${r.id}`} className="underline">
                    {postingWho(r)} · {r.title ?? t(`postings.role.${r.role}` as TKey)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </Alert>
        </section>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <AnalysisCard postingId={postingId} analyses={analyses.data?.analyses ?? []} />
        {/* coluna da pré-análise: antes dela, os assets e os contatos (2026-10-19) */}
        <div className="flex flex-col gap-4">
          <PostingAssets postingId={postingId} onGenerate={setGenerating} />
          <PostingContactsSummary postingId={postingId} contacts={contacts} />
          <PostingExtraLinks postingId={postingId} mainUrl={posting.postingUrl} links={links} />
          <PreAnalysisCard pre={posting.preAnalysis as PreAnalysis | null} />
        </div>
      </div>
      <PostingDocuments postingId={postingId} focusId={documentId} />
      <PostingForm posting={posting} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ContactsCard postingId={postingId} contacts={contacts} />
        <NotesCard postingId={postingId} notes={notes} focusNoteId={noteId} />
      </div>
    </div>
  );
}
