import unittest
import ipaddress
import base64
import json
from unittest.mock import patch, MagicMock
import paramiko
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from vps_ssh_installer import allowed_target, PinnedKey, key_fingerprint, decrypt

class RelayProtection(unittest.TestCase):
 def test_owned_target_required(self):
  networks=[ipaddress.ip_network('8.8.8.8/32')]
  self.assertTrue(allowed_target('8.8.8.8',networks))
  self.assertFalse(allowed_target('1.1.1.1',networks))
  self.assertFalse(allowed_target('169.254.169.254',[ipaddress.ip_network('169.254.169.254/32')]))
 def test_pinned_key_rejects_unknown_host(self):
  key=paramiko.RSAKey.generate(2048)
  with self.assertRaises(paramiko.BadHostKeyException):
   PinnedKey('SHA256:wrong').missing_host_key(None,'8.8.8.8',key)
  PinnedKey(key_fingerprint(key)).missing_host_key(None,'8.8.8.8',key)
 def test_payload_bound_to_server_and_relay(self):
  private=rsa.generate_private_key(public_exponent=65537,key_size=3072)
  aes=AESGCM.generate_key(bit_length=256); iv=b'123456789012'
  wrap=private.public_key().encrypt(aes,padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
  cipher=AESGCM(aes).encrypt(iv,json.dumps({'secret':'test-only'}).encode(),b'server:relay')
  payload={k:base64.b64encode(v).decode() for k,v in {'iv':iv,'key':wrap,'ciphertext':cipher}.items()}
  self.assertEqual(decrypt(private,payload,'server:relay'),{'secret':'test-only'})
  with self.assertRaises(Exception):decrypt(private,payload,'other:relay')
if __name__=='__main__':unittest.main()
