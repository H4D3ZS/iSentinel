import socket
import struct
import plistlib
import os
import sys
import tarfile
import zipfile
import tempfile
import shutil
import paramiko

def get_device_id():
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.connect(('127.0.0.1', 27015))
    req = plistlib.dumps({'MessageType': 'Listen', 'ClientVersionString': 'py-usbmux', 'ProgName': 'isentinel'})
    s.sendall(struct.pack('<IIII', len(req) + 16, 1, 8, 1) + req)

    # Result
    h = s.recv(16)
    l, _, _, _ = struct.unpack('<IIII', h)
    s.recv(l - 16)

    # Attached
    h2 = s.recv(16)
    l2, _, _, _ = struct.unpack('<IIII', h2)
    data = plistlib.loads(s.recv(l2 - 16))
    s.close()
    return data.get('DeviceID', 12)

def open_usbmux_channel(device_id, remote_port=22):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.connect(('127.0.0.1', 27015))
    req = plistlib.dumps({
        'MessageType': 'Connect',
        'ClientVersionString': 'py-usbmux',
        'ProgName': 'isentinel',
        'DeviceID': device_id,
        'PortNumber': socket.htons(remote_port)
    })
    s.sendall(struct.pack('<IIII', len(req) + 16, 1, 8, 1) + req)
    h = s.recv(16)
    l, _, _, _ = struct.unpack('<IIII', h)
    res = plistlib.loads(s.recv(l - 16))
    if res.get('Number') != 0:
        err_code = res.get('Number')
        if err_code == 3:
            raise ConnectionRefusedError("Connection refused on port 22. OpenSSH is not running on the device.")
        raise ConnectionError(f"usbmux connection failed with error {err_code}")
    return s

def test_ssh(username='mobile', password='Programming123'):
    dev_id = get_device_id()
    print(f"[*] Found USB iOS Device (ID: {dev_id}). Connecting to port 22 over USB...")
    sock = open_usbmux_channel(dev_id, 22)
    
    transport = paramiko.Transport(sock)
    transport.start_client()
    
    authenticated = False
    for user in [username, 'mobile', 'root']:
        if authenticated:
            break
        try:
            transport.auth_password(user, password)
            print(f"[+] Authenticated successfully as {user}!")
            authenticated = True
            break
        except Exception:
            pass

    if not authenticated:
        raise paramiko.AuthenticationException(f"Authentication failed for user '{username}' with the provided password.")

    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    ssh._transport = transport

    print("[*] Querying installed applications...")
    stdin, stdout, stderr = ssh.exec_command('find /private/var/containers/Bundle/Application -maxdepth 2 -name "*.app"')
    apps = [line.strip() for line in stdout.readlines() if line.strip()]

    # Highlight third-party apps first
    third_party_names = ['Runner.app', 'Relaxin.app', 'Grab.app', 'Temu.app', 'pinduoduo.app']
    third_party = [a for a in apps if os.path.basename(a) in third_party_names]
    others = [a for a in apps if a not in third_party]
    sorted_apps = third_party + others

    print(f"[+] Found {len(sorted_apps)} app bundles:")
    for i, app_path in enumerate(sorted_apps):
        app_name = os.path.basename(app_path)
        is_user = "*" if app_name in third_party_names else " "
        print(f"  {is_user} [{i + 1}] {app_name} ({app_path})")

    return ssh, transport, sorted_apps

def dump_app(ssh, transport, app_path, output_dir):
    app_name = os.path.basename(app_path)
    clean_name = os.path.splitext(app_name)[0]
    parent_dir = os.path.dirname(app_path)
    remote_tar = f"/tmp/{clean_name}.tar"

    print(f"[*] Archiving {app_name} using tar on device...")
    pkg_cmd = f"rm -f '{remote_tar}' && tar -cf '{remote_tar}' -C '{parent_dir}' '{app_name}'"
    stdin, stdout, stderr = ssh.exec_command(pkg_cmd)
    exit_status = stdout.channel.recv_exit_status()
    if exit_status != 0:
        err = stderr.read().decode('utf-8', errors='ignore')
        print(f"[!] Archiving error: {err}")
        return None

    # Get remote tar size
    stdin, stdout, stderr = ssh.exec_command(f"ls -l '{remote_tar}' | awk '{{print $5}}'")
    remote_size = stdout.read().decode().strip()
    print(f"[+] Archive created on device: {remote_size} bytes. Downloading over USB...")

    temp_dir = tempfile.mkdtemp(prefix='isentinel_dl_')
    local_tar = os.path.join(temp_dir, f"{clean_name}.tar")

    sftp = paramiko.SFTPClient.from_transport(transport)
    sftp.get(remote_tar, local_tar)
    ssh.exec_command(f"rm -f '{remote_tar}'")
    sftp.close()

    print(f"[*] Extracting tar archive locally...")
    tar_extract_dir = os.path.join(temp_dir, 'extracted')
    os.makedirs(tar_extract_dir, exist_ok=True)
    with tarfile.open(local_tar, 'r') as tar:
        tar.extractall(path=tar_extract_dir)

    print(f"[*] Building standard .ipa (Payload/{app_name})...")
    final_ipa_path = os.path.join(output_dir, f"{clean_name}.ipa")
    payload_dir = os.path.join(temp_dir, 'Payload')
    os.makedirs(payload_dir, exist_ok=True)
    shutil.move(os.path.join(tar_extract_dir, app_name), os.path.join(payload_dir, app_name))

    with zipfile.ZipFile(final_ipa_path, 'w', compression=zipfile.ZIP_DEFLATED) as zip_file:
        for root, dirs, files in os.walk(payload_dir):
            for file in files:
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, temp_dir)
                zip_file.write(full_path, rel_path)

    # Cleanup temp
    shutil.rmtree(temp_dir, ignore_errors=True)

    ipa_size = os.path.getsize(final_ipa_path)
    print(f"[+] SUCCESS! Generated IPA: {final_ipa_path} ({ipa_size:,} bytes)")
    return final_ipa_path

if __name__ == '__main__':
    pwd = sys.argv[1] if len(sys.argv) > 1 else 'Programming123'
    app_choice = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    try:
        ssh, transport, apps = test_ssh('mobile', pwd)
        if apps:
            idx = app_choice - 1
            if not (0 <= idx < len(apps)):
                idx = 0
            target = apps[idx]
            out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'out', 'test-fixtures')
            os.makedirs(out_dir, exist_ok=True)
            dump_app(ssh, transport, target, out_dir)
    except ConnectionRefusedError as e:
        print(f"\n[!] {e}")
    except Exception as e:
        print(f"\n[!] Error: {e}")
