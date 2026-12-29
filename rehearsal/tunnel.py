"""Single fixed Windows forward for a separately approved, non-DDL rehearsal."""
from contextlib import contextmanager
import ipaddress
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

_FORWARD = None


def peer(status, host, node):
    ip = ipaddress.IPv4Address(host)
    if (ip not in ipaddress.ip_network("100.64.0.0/10") or not node
            or status.get("BackendState") != "Running"):
        raise RuntimeError("Expected Tailscale peer unavailable")
    peers = [p for p in status["Peer"].values() if host in p["TailscaleIPs"]]
    if len(peers) != 1 or peers[0]["ID"] != node or not peers[0]["Online"]:
        raise RuntimeError("Wrong Tailscale identity")
    return str(ip)


def active():
    return _FORWARD is not None and _FORWARD.poll() is None


def listener(pid):
    # Require the process we started to own the exact loopback listener.
    shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    query = ("Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 "
             "-LocalPort 33070 -ErrorAction SilentlyContinue | "
             "Select-Object -ExpandProperty OwningProcess")
    result = subprocess.run([str(shell), "-NoProfile", "-NonInteractive", "-Command", query],
                            capture_output=True, text=True, timeout=10)
    return result.stdout.strip() == str(pid)


@contextmanager
def forward():
    global _FORWARD
    if sys.platform != "win32" or _FORWARD is not None:
        raise RuntimeError("Windows launcher required")
    tool = Path(os.environ["ProgramFiles"]) / "Tailscale/tailscale.exe"
    status = json.loads(subprocess.check_output([str(tool), "status", "--json"], timeout=10))
    host = peer(status, os.environ["FR_PEER_IP"], os.environ["FR_PEER_ID"])
    account = os.environ["FR_SSH_USER"]
    if not re.fullmatch(r"[a-z_][a-z0-9_-]{0,30}", account):
        raise ValueError("Invalid SSH user")
    known = Path.home() / ".ssh/sentinel_clone_hosts"
    fields = known.read_text(encoding="ascii").split()
    if len(fields) != 3 or fields[:2] != [host, "ssh-ed25519"]:
        raise RuntimeError("Need one independently pinned host key")
    ssh = Path(os.environ["SystemRoot"]) / "System32/OpenSSH/ssh.exe"
    cmd = [str(ssh), "-F", "none", "-N", "-T", "-o", "BatchMode=yes",
           "-o", "IdentitiesOnly=yes", "-i", str(Path.home()/".ssh/sentinel_clone"),
           "-o", 'UserKnownHostsFile="~/.ssh/sentinel_clone_hosts"',
           "-o", "GlobalKnownHostsFile=none", "-o", "StrictHostKeyChecking=yes",
           "-o", "HostKeyAlgorithms=ssh-ed25519", "-o", "ExitOnForwardFailure=yes",
           "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15",
           "-L", "127.0.0.1:33070:127.0.0.1:33070", "-l", account, host]
    proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                            creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        deadline = time.monotonic()+20
        while time.monotonic() < deadline and proc.poll() is None:
            if listener(proc.pid) and proc.poll() is None:
                _FORWARD = proc
                yield
                return
            time.sleep(.25)
        raise RuntimeError("No verified SSH listener")
    finally:
        _FORWARD = None
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=10)
