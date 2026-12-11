# NOTE: This helper pulls installed apps from a test iPhone over USB. The thesis evaluation is
# limited to open-source apps (see Legal and Ethical Considerations), so use it only for apps
# you built yourselves, never App Store apps you do not own the rights to.
import socket
import struct
import plistlib
import os
import sys
import paramiko

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pull_app_usb import get_device_id, open_usbmux_channel, device_password

def main():
    dev_id = get_device_id()
    print(f"[*] Found USB iOS Device (ID: {dev_id}). Connecting...")
    sock = open_usbmux_channel(dev_id, 22)
    transport = paramiko.Transport(sock)
    transport.start_client()
    transport.auth_password('mobile', device_password())

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh._transport = transport

    # Find apps across all standard locations:
    # 1. User installed App Store / Sideloaded apps: /private/var/containers/Bundle/Application
    # 2. Jailbreak apps: /var/jb/Applications
    # 3. System / Custom: /Applications
    cmd = """
    python3 -c '
import os, glob, plistlib, time

paths = glob.glob("/private/var/containers/Bundle/Application/*/*.app") + \
        glob.glob("/var/jb/Applications/*.app") + \
        glob.glob("/Applications/*.app")

items = []
for p in paths:
    plist_p = os.path.join(p, "Info.plist")
    mtime = os.path.getmtime(p)
    name = os.path.basename(p)
    bid = "unknown"
    ver = "unknown"
    if os.path.exists(plist_p):
        try:
            with open(plist_p, "rb") as f:
                d = plistlib.load(f)
                bid = d.get("CFBundleIdentifier", bid)
                ver = d.get("CFBundleShortVersionString", ver)
                name = d.get("CFBundleDisplayName", d.get("CFBundleName", name))
        except Exception:
            pass
    items.append((mtime, name, bid, ver, p))

items.sort(key=lambda x: x[0], reverse=True)
for m, n, b, v, p in items:
    t_str = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(m))
    print(f"{t_str}\t{n}\t{b}\t{v}\t{p}")
' 2>/dev/null || find /private/var/containers/Bundle/Application /var/jb/Applications -name "*.app" -maxdepth 2
    """

    stdin, stdout, stderr = ssh.exec_command(cmd)
    lines = [l.strip() for l in stdout.readlines() if l.strip()]
    print(f"\n[+] Total apps found: {len(lines)}")
    for i, line in enumerate(lines):
        print(f"[{i+1}] {line}")

if __name__ == '__main__':
    main()
