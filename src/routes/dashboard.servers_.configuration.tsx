import { createFileRoute } from '@tanstack/react-router';
import { DeliveryWorkspace } from '@/components/dash/delivery-workspace';
export const Route = createFileRoute('/dashboard/servers_/configuration')({
  validateSearch: (s:Record<string,unknown>):{q?:string} => typeof s['q']==='string'?{q:s['q']}:{},
  head: () => ({meta:[{title:'Configuration MTA par serveur — Email Direct'},{name:'description',content:'Gestion centralisée de vos serveurs KumoMTA et de leurs confirmations réelles.'},{property:'og:title',content:'Configuration MTA par serveur — Email Direct'},{property:'og:description',content:'Délivrabilité et serveurs d’envoi.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
  component: Page,
});
function Page(){const search=Route.useSearch(),navigate=Route.useNavigate();return <DeliveryWorkspace mode="configuration" filter={search.q??''} onFilter={q=>void navigate({search:{q}})}/>;}
