import {describe,it,expect} from 'vitest';
import {sshTarget,sshJobInput,sshStatus,sshReceipt} from '@/lib/ssh-installer';
import {relayPublicKey,sealSshPayload} from '@/lib/ssh-installer.server';
const uuid='11111111-1111-4111-8111-111111111111';
const target={serverId:uuid,port:22,username:'root',authType:'password',secret:'test-only',fingerprint:'SHA256:'+ 'A'.repeat(43)};
describe('SSH installer protection',()=>{
  it.each(['127.0.0.1','10.0.0.1','169.254.169.254','192.0.2.1','198.18.1.2','203.0.113.1','192.168.1.1','224.0.0.1','008.8.8.8'])('rejects reserved or noncanonical target %s',ip=>expect(()=>sshTarget(ip)).toThrow());
  it('accepts canonical global IPv4',()=>expect(sshTarget('8.8.8.8')).toBe('8.8.8.8'));
  it('requires explicit ownership/reinstall confirmation',()=>expect(sshJobInput.safeParse({relayId:uuid,targets:[target],confirm:false}).success).toBe(false));
  it('requires a pinned SSH fingerprint',()=>expect(sshJobInput.safeParse({relayId:uuid,targets:[{...target,fingerprint:''}],confirm:true}).success).toBe(false));
  it('rejects duplicate targets in bulk',()=>expect(sshJobInput.safeParse({relayId:uuid,targets:[target,target],confirm:true}).success).toBe(false));
  it('requires a lease on every receipt',()=>expect(sshReceipt.safeParse({id:uuid,stage:'completed',code:'installer_exit_zero'}).success).toBe(false));
  it('does not equate script exit with a healthy agent',()=>expect(sshStatus('completed','completed','2099-01-01')).toContain('agent à confirmer'));
  it('never presents abandoned work as running',()=>expect(sshStatus('running','installing','2000-01-01')).toContain('Expirée'));
  it('encrypts credentials so only relay private key can open them',async()=>{
    const pair=await crypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
    const pem='-----BEGIN PUBLIC KEY-----\n'+Buffer.from(await crypto.subtle.exportKey('spki',pair.publicKey)).toString('base64')+'\n-----END PUBLIC KEY-----';
    const envelope=await sealSshPayload(await relayPublicKey(pem),{secret:'not-for-storage'},'server:relay');
    expect(JSON.stringify(envelope)).not.toContain('not-for-storage');
    const raw=await crypto.subtle.decrypt({name:'RSA-OAEP'},pair.privateKey,Buffer.from(envelope.key,'base64'));
    const aes=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(envelope.iv,'base64'),additionalData:new TextEncoder().encode('server:relay')},aes,Buffer.from(envelope.ciphertext,'base64'));
    expect(JSON.parse(new TextDecoder().decode(plain))).toEqual({secret:'not-for-storage'});
    await expect(crypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(envelope.iv,'base64'),additionalData:new TextEncoder().encode('other:relay')},aes,Buffer.from(envelope.ciphertext,'base64'))).rejects.toThrow();
  });
});
