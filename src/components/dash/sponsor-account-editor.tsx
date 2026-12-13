import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "./kit";
import { saveSponsorAccount } from "@/lib/finance.functions";
import { accountInput } from "@/lib/finance.schemas";
import type { Database } from "@/integrations/supabase/types";

type Account = Database["public"]["Tables"]["sponsor_accounts"]["Row"];
const empty = {
  name: "",
  provider: "manual",
  currency: "EUR",
  affiliateNumber: "",
  networkId: "",
  autoActivateImports: false,
  campaignApiUrl: "",
  reportingApiUrl: "",
  loginUrl: "",
  homeUrl: "",
  linkTemplate: "",
  description: "",
  status: "active",
  apiKey: "",
};
const cls = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm";
export function SponsorAccountEditor({
  account,
  onClose,
  initialProvider = "manual",
}: {
  account: Account | null;
  initialProvider?: string;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(empty);
  useEffect(() => {
    setDraft(
      account
        ? {
            name: account.name,
            provider: account.provider,
            currency: account.currency,
            affiliateNumber: account.affiliate_number,
            networkId: account.network_id,
            autoActivateImports: account.auto_activate_imports,
            campaignApiUrl: account.campaign_api_url,
            reportingApiUrl: account.reporting_api_url,
            loginUrl: account.login_url,
            homeUrl: account.home_url,
            linkTemplate: account.link_template,
            description: account.description,
            status: account.status,
            apiKey: "",
          }
        : { ...empty, provider: initialProvider },
    );
  }, [account, initialProvider]);
  const save = useServerFn(saveSponsorAccount),
    cache = useQueryClient();
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: async () => {
      setDraft((d) => ({ ...d, apiKey: "" }));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["sponsors"] }),
        cache.invalidateQueries({ queryKey: ["campaign-offers"] }),
      ]);
      toast.success("Compte sponsor enregistré");
      onClose();
    },
    onError: () =>
      toast.error("Enregistrement impossible : vérifiez les paramètres et vos droits."),
  });
  const field = (
    key: Exclude<keyof typeof empty, "autoActivateImports">,
    label: string,
    type = "text",
  ) => (
    <label className="grid gap-1 text-sm">
      {label}
      <Input
        type={type}
        aria-label={label}
        value={draft[key]}
        autoComplete={type === "password" ? "new-password" : "off"}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <Panel title={account ? `Paramètres sponsor — ${account.name}` : "Ajouter un compte sponsor"}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = accountInput.safeParse({
            ...draft,
            ...(account ? { id: account.id } : {}),
          });
          if (!parsed.success) {
            toast.error(parsed.error.issues[0]?.message ?? "Vérifiez les champs");
            return;
          }
          mutation.mutate({ data: parsed.data });
        }}
      >
        {!account && (
          <div className="rounded-lg border border-border p-3">
            <p className="mb-2 text-sm font-medium">Préconfiguration du pilote</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setDraft({
                    ...empty,
                    name: "",
                    provider: "cake",
                    currency: "USD",
                    campaignApiUrl: "https://publisher.cx3ads.com/affiliates/api",
                    reportingApiUrl: "https://publisher.cx3ads.com/affiliates/api",
                    loginUrl: "https://publisher.cx3ads.com/",
                    homeUrl: "https://publisher.cx3ads.com/",
                  })
                }
              >
                Cake · cx3
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDraft({ ...empty, provider: "everflow" })}
              >
                Everflow
              </Button>
              {["tune", "affise"].map((provider) => (
                <Button
                  key={provider}
                  type="button"
                  variant="outline"
                  onClick={() => setDraft({ ...empty, provider })}
                >
                  {provider === "tune" ? "TUNE" : "Affise"}
                </Button>
              ))}
              <Button type="button" variant="outline" onClick={() => setDraft(empty)}>
                Import manuel
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Ajoutez autant de comptes que nécessaire par pilote, chacun avec ses propres
              identifiants. Cake accepte actuellement l’hôte cx3 vérifié ; un autre réseau Cake doit
              être validé avant raccordement. Les préconfigurations ne créent aucune connexion.
            </p>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {field("name", "Nom du sponsor")}
          {draft.provider === "tune"
            ? field("networkId", "Identifiant réseau TUNE")
            : field("affiliateNumber", "Numéro affilié")}
          <label className="grid gap-1 text-sm">
            Pilote API
            <select
              className={cls}
              aria-label="Pilote API"
              value={draft.provider}
              onChange={(e) => setDraft({ ...draft, provider: e.target.value })}
            >
              <option value="manual">Manuel / import</option>
              <option value="everflow">Everflow</option>
              <option value="cake">Cake · hôte cx3 vérifié</option>
              <option value="tune">TUNE</option>
              <option value="affise">Affise</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Devise
            <select
              className={cls}
              aria-label="Devise sponsor"
              value={draft.currency}
              onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
            >
              {["EUR", "USD", "GBP"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="rounded-lg border border-border p-4">
          <legend className="px-2 font-medium">Paramètres API</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {draft.provider !== "tune" && field("campaignApiUrl", "Adresse API campagnes", "url")}
            {draft.provider === "cake" && field("reportingApiUrl", "Adresse API reporting", "url")}
            {draft.provider !== "manual" &&
              field(
                "apiKey",
                account ? "Nouvelle clé API (facultatif)" : "Clé API sponsor",
                "password",
              )}
          </div>
          {draft.provider === "tune" && (
            <p className="mt-3 text-xs text-muted-foreground">
              Dans le portail du réseau TUNE, ouvrez l’accès API affilié et copiez le Network ID et
              la clé. L’adresse API sera construite à partir du Network ID.
            </p>
          )}
          {draft.provider === "affise" && (
            <p className="mt-3 text-xs text-muted-foreground">
              Dans votre compte Affise, copiez la clé API affilié et l’origine HTTPS de l’API
              fournie par votre responsable (hôte réseau affise.com). Les domaines API personnalisés
              nécessitent validation.
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Les clés enregistrées ne sont jamais réaffichées. Laissez le champ vide pour conserver
            la connexion. Pour cx3, la connexion sécurisée du projet est utilisée si aucune clé
            n’est renseignée ici. Cake permet la synchronisation quotidienne des revenus déclarés.
            Les paiements confirmés restent séparés ; Everflow dispose ici de la synchronisation des
            offres.
          </p>
        </fieldset>
        <fieldset className="rounded-lg border border-border p-4">
          <legend className="px-2 font-medium">Portail du sponsor</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {field("loginUrl", "Page de connexion", "url")}
            {field("homeUrl", "Page d’accueil", "url")}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Ouverture du portail uniquement : aucune connexion automatique par mot de passe n’est
            simulée.
          </p>
        </fieldset>
        <fieldset className="rounded-lg border border-border p-4">
          <legend className="px-2 font-medium">Paramètres des liens de suivi</legend>
          <p className="mb-3 text-sm text-muted-foreground">
            Références disponibles : [campaign], [offer], [sponsor], [list], [email], [user],
            [interface].
          </p>
          {field("linkTemplate", "Modèle de lien")}
          <p className="mt-3 text-xs text-muted-foreground">
            Modèle conservé comme référence. Pour le suivi réel, renseignez le lien autorisé dans
            chaque offre avec {"{click_id}"} dans s1 ; [email] ne doit être transmis au sponsor que
            si votre consentement et vos règles de confidentialité le permettent. Les offres non
            autorisées restent en pause.
          </p>
        </fieldset>
        <label className="grid gap-1 text-sm">
          Description / détails
          <Textarea
            aria-label="Description sponsor"
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            aria-label="Activer automatiquement les nouvelles offres prêtes"
            checked={draft.autoActivateImports}
            onChange={(e) => setDraft({ ...draft, autoActivateImports: e.target.checked })}
          />
          Activer automatiquement les nouvelles offres prêtes (autorisation réseau et email, créatif
          et lien affilié requis)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.status === "active"}
            onChange={(e) => setDraft({ ...draft, status: e.target.checked ? "active" : "paused" })}
          />
          Compte actif
        </label>
        <div className="flex flex-wrap gap-2">
          <Button disabled={mutation.isPending}>
            {mutation.isPending ? "Enregistrement…" : "Enregistrer le sponsor"}
          </Button>
          <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>
            Annuler
          </Button>
        </div>
      </form>
    </Panel>
  );
}
