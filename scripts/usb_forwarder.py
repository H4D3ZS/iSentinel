import socket
import threading
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pull_app_usb import get_device_id, open_usbmux_channel

def forward(src, dst):
    try:
        while True:
            data = src.recv(4096)
            if not data:
                break
            dst.sendall(data)
    except Exception:
        pass
    finally:
        src.close()
        dst.close()

def main():
    dev_id = get_device_id()
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(('127.0.0.1', 2222))
    server.listen(5)
    print(f"[*] USB Tunnel listening on 127.0.0.1:2222 -> iPhone Device {dev_id}:22", flush=True)

    while True:
        client_sock, addr = server.accept()
        try:
            device_sock = open_usbmux_channel(dev_id, 22)
            t1 = threading.Thread(target=forward, args=(client_sock, device_sock), daemon=True)
            t2 = threading.Thread(target=forward, args=(device_sock, client_sock), daemon=True)
            t1.start()
            t2.start()
        except Exception as e:
            print(f"[!] Failed to connect to device port 22: {e}", flush=True)
            client_sock.close()

if __name__ == '__main__':
    main()
