import { createFileRoute } from '@tanstack/react-router';
export const Route=createFileRoute('/api/public/agent/probe.py')({server:{handlers:{GET:async()=>{
  const {vpsProbeScript}=await import('@/lib/vps-probe-script.server');
  return new Response(vpsProbeScript,{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
}}}});
