// Fixed operations only. No secrets, shell interpolation, recipient data or arbitrary targets.
export const serverControlScript = `#!/usr/bin/env python3
import json, os, shutil, subprocess, urllib.request, ipaddress
ORIGIN='https://mail-reputation-cloud.lovable.app'
def token():
    value=os.environ.get('KAG_TOKEN')
    if value: return value
    with open('/etc/kumo-agent/env') as f:
        for line in f:
            if line.startswith('KAG_TOKEN='): return line.split('=',1)[1].strip().strip(chr(34)).strip(chr(39))
    raise RuntimeError('agent unavailable')
def api(payload=None):
    req=urllib.request.Request(ORIGIN+'/api/public/agent/operations',data=None if payload is None else json.dumps(payload).encode(),headers={'Authorization':'Bearer '+token(),'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=10) as response:
        return json.loads(response.read(32768))
def run(args):
    return subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=15,check=False)
def addresses():
    r=run(['ip','-j','-4','address','show'])
    if r.returncode: raise RuntimeError('inventory unavailable')
    out=[]
    for interface in json.loads(r.stdout[:65536]):
        for a in interface.get('addr_info',[]):
            ip=a.get('local','')
            if ipaddress.ip_address(ip).version==4 and ipaddress.ip_address(ip).is_global: out.append(ip)
    return sorted(set(out))[:128]
def execute(operation):
    kind=operation['kind']
    active=run(['systemctl','is-active','--quiet','kumomta']).returncode==0
    total,used,free=shutil.disk_usage('/var/spool/kumomta' if os.path.isdir('/var/spool/kumomta') else '/')
    result={'kumoActive':active,'diskUsedPct':round(used/total*100,2),'addresses':[],'reloaded':False}
    if kind=='inventory': result['addresses']=addresses()
    elif kind=='reload':
        if not active: return False,result
        checked=run(['/opt/kumomta/sbin/kumod','--user','kumod','--validate','--policy','/opt/kumomta/etc/policy/init.lua'])
        if checked.returncode: return False,result
        result['reloaded']=run(['systemctl','reload','kumomta']).returncode==0
        return result['reloaded'],result
    elif kind!='diagnostic': return False,result
    return True,result
def main():
    for operation in api().get('operations',[]):
        try: ok,result=execute(operation)
        except Exception:
            ok=False;result={'kumoActive':False,'diskUsedPct':0,'addresses':[],'reloaded':False}
        api({'id':operation['id'],'leaseToken':operation['leaseToken'],'ok':ok,'result':result})
if __name__=='__main__':
    try: main()
    except Exception: raise SystemExit('Operation non confirmee. Consulter le tableau de bord.')
`;