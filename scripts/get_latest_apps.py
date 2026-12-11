# NOTE: This helper pulls installed apps from a test iPhone over USB. The thesis evaluation is
# limited to open-source apps (see Legal and Ethical Considerations), so use it only for apps
# you built yourselves, never App Store apps you do not own the rights to.
import socket
import struct
import plistlib
import os
import sys
import tarfile
import zipfile
import tempfile
import shutil
import time
import paramiko

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pull_app_usb import get_device_id, open_usbmux_channel, device_password

USER_APP_NAMES = {
    'ChatGPT.app',
    'Claude.app',
    'GCash.app',
    'BankPH.app',
    'Grab.app',
    'Canva.app',
    'Threads.app',
    'pinduoduo.app',
    'Sileo.app',
    'NewTerm.app',
    'RootHide.app',
    'Runner.app',
    'Temu.app',
    'Relaxin.app'
}

def dump_single_app(ssh, transport, app_path, output_dir):
    app_name = os.path.basename(app_path)
    clean_name = os.path.splitext(app_name)[0]
    parent_dir = os.path.dirname(app_path)
    remote_tar = f"/tmp/{clean_name}.tar"
    final_ipa_path = os.path.join(output_dir, f"{clean_name}.ipa")

    print(f"\n==================================================")
    print(f"[*] Processing: {app_name} from {parent_dir}")
    print(f"==================================================")

    # 1. Tar on device
    print(f"[*] Creating tarball on device: {remote_tar}...")
    pkg_cmd = f"rm -f '{remote_tar}' && tar -cf '{remote_tar}' -C '{parent_dir}' '{app_name}'"
    stdin, stdout, stderr = ssh.exec_command(pkg_cmd)
    exit_status = stdout.channel.recv_exit_status()
    if exit_status != 0:
        err = stderr.read().decode('utf-8', errors='ignore')
        print(f"[!] Error creating tar on device: {err}")
        return None

    temp_dir = tempfile.mkdtemp(prefix=f'isentinel_{clean_name}_')
    local_tar = os.path.join(temp_dir, f"{clean_name}.tar")

    try:
        sftp = paramiko.SFTPClient.from_transport(transport)
        remote_stat = sftp.stat(remote_tar)
        remote_size_mb = remote_stat.st_size / (1024 * 1024)
        print(f"[+] Remote archive created: {remote_size_mb:.2f} MB ({remote_stat.st_size:,} bytes)")

        print(f"[*] Transferring over USB (SFTP)...")
        last_pct = [-1]
        def progress_cb(transferred, total):
            pct = int((transferred / total) * 100) if total else 0
            if pct != last_pct[0] and pct % 25 == 0:
                last_pct[0] = pct
                mb_transferred = transferred / (1024 * 1024)
                mb_total = total / (1024 * 1024)
                print(f"    [SFTP {pct}%] {mb_transferred:.1f}/{mb_total:.1f} MB")

        sftp.get(remote_tar, local_tar, callback=progress_cb)
        sftp.close()

        print(f"[*] Packaging directly into standard IPA (Payload/{app_name})...")
        with tarfile.open(local_tar, 'r') as tar, zipfile.ZipFile(final_ipa_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=1) as zip_file:
            for member in tar.getmembers():
                if member.isfile():
                    f = tar.extractfile(member)
                    if f:
                        norm_name = member.name.replace('\\', '/').lstrip('/')
                        if norm_name.startswith(app_name + '/'):
                            zip_path = f"Payload/{norm_name}"
                        elif norm_name == app_name:
                            zip_path = f"Payload/{app_name}"
                        else:
                            zip_path = f"Payload/{app_name}/{norm_name}"
                        zip_file.writestr(zip_path, f.read())

        final_size_mb = os.path.getsize(final_ipa_path) / (1024 * 1024)
        print(f"[+] Successfully generated: {final_ipa_path} ({final_size_mb:.2f} MB)")
        return final_ipa_path
    finally:
        ssh.exec_command(f"rm -f '{remote_tar}'")
        shutil.rmtree(temp_dir, ignore_errors=True)

def connect_device(timeout=120):
    print("[*] Waiting for iPhone XR USB connection...")
    dev_id = get_device_id(wait_for_device=True, timeout=timeout)
    print(f"[*] Found iPhone XR (USB Device ID: {dev_id}). Connecting to SSH port 22...")
    sock = open_usbmux_channel(dev_id, 22)
    transport = paramiko.Transport(sock)
    transport.start_client()
    transport.auth_password('mobile', device_password())
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh._transport = transport
    print(f"[+] Successfully authenticated via SSH on device {dev_id}!")
    return ssh, transport, dev_id

def main():
    ssh, transport, dev_id = connect_device()

    # Find user apps
    cmd = "find /private/var/containers/Bundle/Application /var/jb/Applications -maxdepth 2 -name '*.app'"
    stdin, stdout, stderr = ssh.exec_command(cmd)
    all_app_paths = [l.strip() for l in stdout.readlines() if l.strip()]

    target_apps = []
    for p in all_app_paths:
        name = os.path.basename(p)
        if name in USER_APP_NAMES:
            target_apps.append(p)

    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'out', 'test-fixtures')
    os.makedirs(out_dir, exist_ok=True)

    print(f"\n[+] Found {len(target_apps)} target user/downloaded apps on device:")
    for i, p in enumerate(target_apps):
        name = os.path.basename(p)
        clean = os.path.splitext(name)[0]
        exists = os.path.exists(os.path.join(out_dir, f"{clean}.ipa"))
        status = "(Already extracted)" if exists else "(New to download)"
        print(f"  [{i+1:2d}] {name:<18} {status:<24} {p}")

    # Prioritize apps not yet extracted
    new_apps = [p for p in target_apps if not os.path.exists(os.path.join(out_dir, f"{os.path.splitext(os.path.basename(p))[0]}.ipa"))]
    print(f"\n[*] Apps to extract now: {len(new_apps)}")

    extracted_ipas = []
    for app_path in new_apps:
        try:
            if not transport.is_active():
                print("[*] Connection dropped. Reconnecting to device...")
                ssh, transport, dev_id = connect_device()
            ipa = dump_single_app(ssh, transport, app_path, out_dir)
            if ipa:
                extracted_ipas.append(ipa)
        except Exception as e:
            print(f"[!] Failed to extract {app_path}: {e}")
            try:
                ssh, transport, dev_id = connect_device()
            except Exception:
                pass

    print(f"\n==================================================")
    print(f"[+] All requested app extractions complete!")
    print(f"[+] Total new IPAs extracted in this run: {len(extracted_ipas)}")
    for ipa in extracted_ipas:
        print(f"  • {os.path.basename(ipa)} ({os.path.getsize(ipa)/(1024*1024):.2f} MB)")
    print(f"==================================================")

if __name__ == '__main__':
    main()
