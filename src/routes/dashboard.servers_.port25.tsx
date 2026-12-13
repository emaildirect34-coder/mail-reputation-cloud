import {createFileRoute} from '@tanstack/react-router';
import {VpsMonitor} from '@/components/dash/vps-monitor';
export const Route=createFileRoute('/dashboard/servers_/port25')({head:()=>({meta:[{title:'Tests port 25 — Email Direct'},{name:'description',content:'Vérifier le SMTP sortant depuis chaque VPS sans envoyer d’email.'},{property:'og:title',content:'Tests port 25 — Email Direct'},{property:'og:description',content:'État confirmé des tests SMTP par agent.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:()=> <VpsMonitor tests/>});
