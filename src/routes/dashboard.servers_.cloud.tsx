import { createFileRoute } from '@tanstack/react-router';
import { CloudInstaller } from '@/components/dash/cloud-installer';
export const Route = createFileRoute('/dashboard/servers_/cloud')({head:()=>({meta:[{title:'Installation cloud — Email Direct'},{name:'description',content:'Catalogue VPS connecté et installation KumoMTA.'},{property:'og:title',content:'Installation cloud — Email Direct'},{property:'og:description',content:'Création des serveurs et confirmation des agents.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:CloudInstaller});
