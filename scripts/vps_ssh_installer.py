#!/usr/bin/env python3
"""Dedicated control VPS only. No inbound service, no arbitrary command API."""
import base64
import hashlib
import io
import ipaddress
import json
import os
import re
import shlex
import time
import urllib.request
import datetime
from pathlib import Path
import paramiko
from cryptography.hazmat.primitives import serialization, hashes
from cryptography.hazmat.primitives.asymmetric import padding
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

API_ORIGIN = "https://mail-reputation-cloud.lovable.app"
INSTALL_URL = API_ORIGIN + "/api/public/agent/install.sh"


def allowed_target(ip, networks):
    address = ipaddress.ip_address(ip)
    return address.version == 4 and address.is_global and any(address in n for n in networks)


def key_fingerprint(key):
    return "SHA256:" + base64.b64encode(hashlib.sha256(key.asbytes()).digest()).decode().rstrip("=")


class PinnedKey(paramiko.MissingHostKeyPolicy):
    def __init__(self, fingerprint):
        self.fingerprint = fingerprint.rstrip("=")

    def missing_host_key(self, client, hostname, key):
        if key_fingerprint(key) != self.fingerprint:
            raise paramiko.BadHostKeyException(hostname, key, key)
        # Only the key verified above is trusted. No persistence or auto-add.


def request(token, body=None):
    req = urllib.request.Request(API_ORIGIN + "/api/public/agent/ssh-jobs", data=None if body is None else json.dumps(body).encode(), headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as response:
        raw = response.read(128 * 1024 + 1)
        if len(raw) > 128 * 1024:
            raise ValueError("response too large")
        return json.loads(raw)


def receipt(token, job, stage, code):
    request(token, {"id": job["id"], "leaseToken": job["leaseToken"], "stage": stage, "code": code})


def decrypt(private_key, payload, context):
    key = private_key.decrypt(base64.b64decode(payload["key"], validate=True), padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
    return json.loads(AESGCM(key).decrypt(base64.b64decode(payload["iv"], validate=True), base64.b64decode(payload["ciphertext"], validate=True), context.encode()))


def install(token, private_key, networks, job):
    client = None
    code = "relay_error"
    try:
        deadline = datetime.datetime.fromisoformat(job["expiresAt"].replace("Z", "+00:00")).timestamp()
        if time.time() >= deadline:
            return
        data = decrypt(private_key, job["payload"], job["serverId"] + ":" + job["relayId"])
        if data["serverId"] != job["serverId"] or not allowed_target(data["ip"], networks) or data["username"] != "root":
            code = "target_denied"
            raise ValueError()
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(PinnedKey(data["fingerprint"]))
        args = {"hostname": data["ip"], "port": int(data["port"]), "username": "root", "timeout": 15, "banner_timeout": 15, "auth_timeout": 15, "allow_agent": False, "look_for_keys": False}
        if data["authType"] == "password":
            args["password"] = data["secret"]
        elif data["authType"] == "key":
            for cls in (paramiko.Ed25519Key, paramiko.RSAKey, paramiko.ECDSAKey):
                try:
                    args["pkey"] = cls.from_private_key(io.StringIO(data["secret"]))
                    break
                except paramiko.SSHException:
                    continue
            if "pkey" not in args:
                code = "auth_failed"
                raise ValueError()
        else:
            raise ValueError()
        if not re.fullmatch(r"[a-f0-9]{64}", data["installerSha256"]):
            raise ValueError()
        code = "connection_failed"
        client.connect(**args)
        args.clear()
        data["secret"] = ""
        # Rotate agent token only after verified host key and successful authentication.
        receipt(token, job, "installing", "installer_exit_zero")
        code = "installer_failed"
        # Fixed command only. Agent token travels on stdin, not in command argv or logs.
        command = "bash -c " + shlex.quote('set -euo pipefail; IFS= read -r KAG_TOKEN; export KAG_TOKEN; f=$(mktemp); trap \'rm -f "$f"\' EXIT; curl --fail --silent --show-error --max-time 45 ' + shlex.quote(INSTALL_URL) + ' -o "$f"; echo ' + shlex.quote(data['installerSha256'] + '  ') + '"$f" | sha256sum -c - >/dev/null; bash "$f"')
        stdin, stdout, stderr = client.exec_command(command, timeout=15)
        stdin.write(data["agentToken"] + "\n")
        stdin.flush()
        stdin.channel.shutdown_write()
        data["agentToken"] = ""
        channel = stdout.channel
        # Discard bounded chunks continuously. Never forward stdout/stderr or exceptions.
        execution_deadline = min(deadline - 10, time.time() + 780)
        while not channel.exit_status_ready():
            if time.time() >= execution_deadline:
                code = "timeout"
                channel.close()
                raise TimeoutError()
            if channel.recv_ready():
                channel.recv(8192)
            if channel.recv_stderr_ready():
                channel.recv_stderr(8192)
            time.sleep(0.1)
        if channel.recv_exit_status() != 0:
            raise ValueError()
        receipt(token, job, "completed", "installer_exit_zero")
        return
    except paramiko.BadHostKeyException:
        code = "host_key_mismatch"
    except paramiko.AuthenticationException:
        code = "auth_failed"
    except TimeoutError:
        code = "timeout"
    except Exception:
        pass
    finally:
        if client:
            client.close()
    try:
        receipt(token, job, "failed", code)
    except Exception:
        pass  # Lease expires; never auto-retry an installation.


def main():
    token = os.environ["SSH_RELAY_TOKEN"]
    path = Path(os.environ["SSH_RELAY_PRIVATE_KEY"])
    if path.stat().st_mode & 0o077:
        raise SystemExit("Private key permissions must be 0600")
    key = serialization.load_pem_private_key(path.read_bytes(), password=None)
    networks = [ipaddress.ip_network(n.strip()) for n in os.environ["SSH_RELAY_ALLOWED_CIDRS"].split(",") if n.strip()]
    if not networks or any(n.version != 4 or n.prefixlen < 24 for n in networks):
        raise SystemExit("Configure owned IPv4 /24 or narrower targets")
    while True:
        try:
            for job in request(token).get("jobs", []):
                install(token, key, networks, job)
        except Exception:
            pass  # Do not log provider responses, credentials or exception bodies.
        time.sleep(5)


if __name__ == "__main__":
    main()
