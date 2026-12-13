export const vpsProbeScript = `#!/usr/bin/env python3
# Read-only test on the sending VPS. No email is sent; no arbitrary host is accepted.
import os, json, socket, ipaddress, time, urllib.request
ORIGIN = 'https://mail-reputation-cloud.lovable.app'
def token():
    value = os.environ.get('KAG_TOKEN')
    if value: return value
    for path in ('/etc/kumo-agent.env', '/etc/kumo-agent/env'):
        try:
            with open(path) as f:
                for line in f:
                    if line.startswith('KAG_TOKEN='): return line.split('=',1)[1].strip().strip(chr(34)).strip(chr(39))
        except FileNotFoundError: pass
    raise SystemExit('Jeton agent absent. Utilisez KAG_TOKEN uniquement sur ce VPS.')
TOKEN = token()
def api(payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(ORIGIN+'/api/public/agent/probes', data=data, headers={'Authorization':'Bearer '+TOKEN,'Content-Type':'application/json'})
    with urllib.request.urlopen(req, timeout=10) as response: return json.load(response)
def outbound():
    try:
        infos = socket.getaddrinfo('check.mailsuite.me',25,type=socket.SOCK_STREAM)
        addresses = list(dict.fromkeys(info[4][0] for info in infos))[:2]
        if not addresses or any(not ipaddress.ip_address(ip).is_global for ip in addresses): return 'unknown'
        for ip in addresses:
            try:
                with socket.create_connection((ip,25),timeout=4) as s:
                    s.settimeout(3)
                    banner = s.recv(512)
                    if banner.startswith(b'220'): return 'open'
            except (OSError, TimeoutError): pass
        return 'unknown'
    except OSError: return 'unknown'
def listener():
    try:
        with socket.create_connection(('127.0.0.1',25),timeout=2): return 'open'
    except ConnectionRefusedError: return 'closed'
    except OSError: return 'unknown'
for probe in api().get('probes',[]):
    started=time.monotonic()
    result={'outbound':outbound(),'listener':listener(),'durationMs':min(30000,int((time.monotonic()-started)*1000))}
    api({'id':probe['id'],'leaseToken':probe['leaseToken'],'result':result})
    print('Test SMTP termine : '+json.dumps(result))
`;
