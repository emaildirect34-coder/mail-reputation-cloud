import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Filter, Mail, Network, Settings, CheckSquare, Edit3, X, Zap } from "lucide-react";
import { readCampaignVmtaPools } from "@/lib/sending.functions";
import { StudioQueueStatus } from './studio-queue-status';

const inCls = "h-7 w-full min-w-0 rounded-md border border-border bg-card px-2 text-[11.5px] focus:outline-none focus:ring-1 focus:ring-ring";
const lbl = "text-[11.5px] font-semibold";

function Box({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="card-lux mb-3 p-3.5">
    <header className="mb-2.5 flex items-center gap-2"><span className="text-primary [&_svg]:size-5">{icon}</span><h2 className="font-display text-[16px] font-bold text-primary">{title}</h2></header>
    <div className="space-y-2">{children}</div>
  </section>;
}
const Arrow = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) =>
  <Button type="button" size="icon" aria-label={label} title={label} onClick={onClick} className="h-6 w-8 rounded bg-neon-green text-primary-foreground hover:bg-neon-green/90 [&_svg]:size-3.5">{children}</Button>;

type PacingKey = "pacingScript" | "pacingRotate" | "pacingRate" | "pacingUnit" | "pacingBatch" | "pacingPause" | "pacingPauseUnit";
export function BuilderDelivery({ servers, serverId, poolId, onServer, onPool, pacing, onPacing }: {
  servers: { id: string; label: string }[]; serverId: string; poolId: string; onServer: (id: string) => void; onPool: (id: string) => void;
  pacing: { script: string; rotate: string; rate: string; unit: string; batch: string; pause: string; pauseUnit: string }; onPacing: (key: PacingKey, value: string) => void;
}) {
  const readPools = useServerFn(readCampaignVmtaPools);
  const pools = useQuery({ queryKey: ["campaign-vmta-pools"], queryFn: () => readPools() });
  const [qa, setQa] = useState(""), [qb, setQb] = useState(""), [qi, setQi] = useState("");
  const [hl, setHl] = useState("");
  const avail = servers.filter(x => x.id !== serverId && x.label.toLowerCase().includes(qa.toLowerCase()));
  const chosen = servers.filter(x => x.id === serverId && x.label.toLowerCase().includes(qb.toLowerCase()));
  const poolList = (pools.data ?? []).filter(p => (!serverId || p.serverIds.includes(serverId)) && p.name.toLowerCase().includes(qi.toLowerCase()));
  const selPool = (pools.data ?? []).find(p => p.id === poolId);
  const listCls = "h-24 overflow-y-auto rounded-md border border-border bg-card p-1 text-[11.5px]";

  return <>
    <Box title="Délivrabilité" icon={<Zap />}>
      <p className="flex items-center gap-1.5 text-[13px] font-bold text-primary"><Network className="size-4" />Serveurs de livraison :</p>
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2">
        <div className="space-y-1"><input aria-label="Rechercher serveur disponible" placeholder="Rechercher..." value={qa} onChange={e => setQa(e.target.value)} className={inCls} />
          <div className={listCls}>{avail.map(x => <button type="button" key={x.id} onClick={() => setHl(x.id)} onDoubleClick={() => onServer(x.id)} className={`block w-full truncate rounded px-1.5 py-0.5 text-left ${hl === x.id ? "bg-primary text-primary-foreground" : "hover:bg-primary/10"}`}>{x.label}</button>)}{servers.length === 0 && <p className="p-1 text-muted-foreground">Aucun serveur avec agent.</p>}</div></div>
        <div className="flex flex-col gap-1.5 pt-8">
          <Arrow label="Choisir le premier serveur disponible" onClick={() => avail[0] && onServer(avail[0].id)}><ChevronsRight /></Arrow>
          <Arrow label="Ajouter" onClick={() => hl && hl !== serverId && onServer(hl)}><ChevronRight /></Arrow>
          <Arrow label="Retirer" onClick={() => { onServer(""); onPool(""); }}><ChevronLeft /></Arrow>
          <Arrow label="Tout retirer" onClick={() => { onServer(""); onPool(""); }}><ChevronsLeft /></Arrow>
        </div>
        <div className="space-y-1"><input aria-label="Rechercher serveur choisi" placeholder="Rechercher..." value={qb} onChange={e => setQb(e.target.value)} className={inCls} />
          <div className={listCls}>{chosen.map(x => <div key={x.id} className="truncate rounded bg-primary px-1.5 py-0.5 text-primary-foreground">{x.label}</div>)}</div>
          <p className="text-right text-[10.5px] text-muted-foreground">{serverId ? 1 : 0}</p></div>
      </div>
      <p className="text-xs text-muted-foreground">Un serveur par campagne · pools VMTA associés ci-dessous.</p>

      <p className="flex items-center gap-1.5 pt-1 text-[13px] font-bold text-primary"><Settings className="size-4" />Interfaces (VMTA & SMTP) :</p>
      <input aria-label="Rechercher interface" placeholder="Rechercher..." value={qi} onChange={e => setQi(e.target.value)} className={inCls} />
      <div className="max-h-20 overflow-y-auto rounded-md border border-border bg-card text-[11.5px]">
        {poolList.map(p => <button type="button" key={p.id} onClick={() => onPool(p.id)} className={`flex w-full items-center gap-2 px-2 py-1 text-left ${p.id === poolId ? "bg-primary/10 font-semibold text-primary" : "hover:bg-primary/5"}`}>[{servers.find(x => p.serverIds.includes(x.id))?.label ?? "—"}] - {p.name}{p.id === poolId && <X className="ml-auto size-3.5" onClick={e => { e.stopPropagation(); onPool(""); }} />}</button>)}
        {poolList.length === 0 && <p className="px-2 py-1 text-muted-foreground">{serverId ? "Aucun pool VMTA pour ce serveur (IPs du serveur utilisées)." : "Choisissez d’abord un serveur."}</p>}
      </div>
      <div className="flex items-center justify-end gap-1"><span className="mr-1 rounded border border-border px-1.5 text-[10.5px]">{selPool ? 1 : 0}/{poolList.length}</span>
        {[CheckSquare, Edit3, Filter].map((I, i) => <span key={i} className="grid size-5 place-items-center rounded bg-primary text-primary-foreground"><I className="size-3" /></span>)}</div>

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button asChild variant="outline" size="sm"><Link to="/dashboard/shaping"><Settings className="size-4" />Traffic Shaping</Link></Button>
        <Button asChild variant="outline" size="sm"><Link to="/dashboard/warmup"><Zap className="size-4" />Warm-up</Link></Button>
      </div>
      <div className="space-y-2 border-t border-border pt-2"><p className="text-[13px] font-bold text-primary">Rythme d’envoi de la campagne</p>
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 pt-1">
        <span className={lbl}>Script d’envoi :</span><select aria-label="Script d’envoi" value={pacing.script} onChange={e => onPacing("pacingScript", e.target.value)} className={inCls}><option value="queue">File d’attente (x par temps)</option><option value="delay">File d’attente (x par délai)</option><option value="burst">Rafale (sans rythme de campagne)</option></select>
        <span className={lbl}>Changer d’interface (IP) après :</span><div className="flex items-center gap-2"><input aria-label="Rotation IP" value={pacing.rotate} onChange={e => onPacing("pacingRotate", e.target.value)} className={inCls} /><span className="text-[11px]">Email(s)</span></div>
        <span className={lbl}>Vitesse d’envoi :</span><div className="flex items-center gap-2"><input aria-label="Vitesse" value={pacing.rate} onChange={e => onPacing("pacingRate", e.target.value)} className={inCls} /><span className="whitespace-nowrap text-[11px]">Emails/s</span><select aria-label="Unité" value={pacing.unit} onChange={e => onPacing("pacingUnit", e.target.value)} className={inCls}><option value="minute">Minute</option><option value="hour">Heure</option></select></div>
        <span className={lbl}>Batch :</span><div className="flex items-center gap-2"><input aria-label="Batch" value={pacing.batch} onChange={e => onPacing("pacingBatch", e.target.value)} className={inCls} /><span className="whitespace-nowrap text-[11px]">emails par livraison.</span></div>
        <span className={lbl}>Pause :</span><div className="flex items-center gap-2"><input aria-label="Pause" value={pacing.pause} onChange={e => onPacing("pacingPause", e.target.value)} className={inCls} /><select aria-label="Unité pause" value={pacing.pauseUnit} onChange={e => onPacing("pacingPauseUnit", e.target.value)} className={inCls}><option value="minute">Minute</option><option value="second">Seconde</option></select><span className="whitespace-nowrap text-[10.5px]">avant le prochain envoi.</span></div>
      </div>
      {pacing.script === 'delay' && <p className="text-xs text-muted-foreground">Un lot de {pacing.batch || '0'} emails devient disponible, puis une pause de {pacing.pause || '0'} {pacing.pauseUnit === 'second' ? 'seconde(s)' : 'minute(s)'} avant le suivant. La vitesse maximum, la chauffe et les limites FAI restent appliquées.</p>}
      <StudioQueueStatus serverId={serverId} />
      </div>
      <p className="text-[10.5px] text-muted-foreground">Le rythme réel est appliqué par le Traffic Shaping et le Warm-up de chaque IP.</p>
    </Box>
    <section className="border-t border-border py-3 text-sm"><h3 className="font-semibold text-primary">Réponses des destinataires</h3>
      <p className="mt-1 text-xs text-muted-foreground">Les réponses reçues sur l’adresse de réponse de vos profils expéditeur sont collectées et consultables.</p>
      <Button asChild variant="outline" size="sm" className="mt-2"><Link to="/dashboard/sender-profiles">Gérer les profils et leurs réponses</Link></Button>
    </section>
  </>;
}
