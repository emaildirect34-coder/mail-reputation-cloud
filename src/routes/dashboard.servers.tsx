import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { DeliveryWorkspace } from '@/components/dash/delivery-workspace';
export const Route = createFileRoute('/dashboard/servers')({
  validateSearch: (search: Record<string, unknown>): { server?: string; q?:string } => {
    const server = z.string().uuid().safeParse(search['server']);
    return { ...(server.success ? { server: server.data } : {}), ...(typeof search['q']==='string'?{q:search['q']}: {}) };
  },
  head: () => ({ meta: [
    { title: 'Serveurs réels — Email Direct' },
    { name: 'description', content: 'VPS, agents KumoMTA, IP et événements SMTP confirmés.' },
    { property: 'og:title', content: 'Serveurs réels — Email Direct' },
    { property: 'og:description', content: 'VPS, agents KumoMTA, IP et événements SMTP confirmés.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: ServersPage,
});

function ServersPage() {
  const { server,q } = Route.useSearch(),navigate=Route.useNavigate();
  return <DeliveryWorkspace mode="servers" initialServerId={server??''} filter={q??''} onFilter={q=>void navigate({search:prev=>({...prev,q})})}/>;
}
