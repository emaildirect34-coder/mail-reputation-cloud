import { describe,it,expect } from 'vitest';
import { mtaLimits,lowerLimits,bounceCategory,parseBulk,operationInput,connectionInput } from '@/lib/delivery-management';
describe('Gestion industrielle protégée',()=>{
  it('le serveur ne relève jamais les plafonds globaux',()=>{expect(lowerLimits({connections:2,messagesPerHour:50,deliveriesPerConnection:10,tls:'required'},{connections:10,messagesPerHour:1000,deliveriesPerConnection:100,tls:'opportunistic'})).toEqual({connections:2,messagesPerHour:50,deliveriesPerConnection:10,tls:'required'});});
  it('refuse un débit illimité',()=>expect(mtaLimits.safeParse({connections:1200,messagesPerHour:Infinity,deliveriesPerConnection:100,tls:'required'}).success).toBe(false));
  it('un refus de politique n’est pas une boîte inexistante',()=>expect(bounceCategory(550,'550 5.7.1 policy rejected')).toBe('Politique / authentification'));
  it('un report temporaire ne supprime pas un destinataire',()=>expect(bounceCategory(421,'421 temporarily blocked')).toBe('Temporaire · réessayer avec freinage'));
  it('identifie uniquement le statut explicite de boîte inexistante',()=>expect(bounceCategory(550,'550 5.1.1 user unknown')).toBe('Adresse inexistante · statut explicite'));
  it('refuse les mots de passe dans le lot',()=>expect(()=>parseBulk('srv,1.2.3.4,root,password','srv')).toThrow());
  it('refuse les doublons du lot',()=>expect(()=>parseBulk('srv,1.2.3.4\nsrv2,1.2.3.4','srv')).toThrow());
  it('refuse une commande arbitraire',()=>expect(operationInput.safeParse({serverId:'00000000-0000-4000-8000-000000000001',kind:'shell',confirm:true}).success).toBe(false));
  it('exige une confirmation d’opération',()=>expect(operationInput.safeParse({serverId:'00000000-0000-4000-8000-000000000001',kind:'reload'}).success).toBe(false));
  it('ne permet pas un relais sans TLS',()=>expect(connectionInput.safeParse({name:'SMTP',provider:'smtp',groupId:'00000000-0000-4000-8000-000000000001',host:'smtp.example.com',port:587,username:'owner',secret:'password-test',fromEmail:'owner@example.com',tlsMode:'none'}).success).toBe(false));
});describe('serveurs déjà chauffés',()=>{
  it('accepte un plafond élevé pour une IP établie',()=>expect(mtaLimits.safeParse({connections:20,messagesPerHour:100000,deliveriesPerConnection:100,tls:'opportunistic'}).success).toBe(true));
});
