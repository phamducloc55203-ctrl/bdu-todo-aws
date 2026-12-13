"""
Tao tai HTTP vao trang web cua ban de kiem tra Auto Scaling.

Cach chay:
    python load_test.py                      # hoi ten mien khi chay
    python load_test.py bdutuhoc.id.vn       # truyen ten mien truc tiep
    python load_test.py bdutuhoc.id.vn --threads 200 --minutes 10

Nhan Ctrl+C de dung som. Chi dung voi he thong cua chinh ban.
"""
import argparse
import http.client
import itertools
import threading
import time
from collections import Counter
from urllib.parse import urlparse


def parse_args():
    p = argparse.ArgumentParser(description="Tao tai HTTP de kiem tra Auto Scaling")
    p.add_argument("domain", nargs="?", help="Ten mien hoac URL, vd: bdutuhoc.id.vn")
    p.add_argument("--threads", type=int, default=100, help="So luong gui song song (mac dinh 100)")
    p.add_argument("--minutes", type=float, default=15, help="Thoi gian chay, phut (mac dinh 15)")
    p.add_argument("--paths", default="/api/images,/api/todos",
                   help="Cac duong dan goi xen ke, cach nhau dau phay")
    p.add_argument("--timeout", type=float, default=15, help="Timeout moi request, giay")
    return p.parse_args()


class Stats:
    def __init__(self):
        self.lock = threading.Lock()
        self.codes = Counter()
        self.errors = Counter()
        self.count = 0
        self.latency_sum = 0.0

    def ok(self, code, latency):
        with self.lock:
            self.codes[code] += 1
            self.count += 1
            self.latency_sum += latency

    def fail(self, name):
        with self.lock:
            self.errors[name] += 1
            self.count += 1

    def snapshot_and_reset(self):
        with self.lock:
            snap = (self.count, self.latency_sum, dict(self.codes), dict(self.errors))
            self.count, self.latency_sum = 0, 0.0
            self.codes.clear()
            self.errors.clear()
        return snap


def worker(scheme, host, port, paths, timeout, stop, stats):
    conn_cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
    conn = None
    for path in itertools.cycle(paths):
        if stop.is_set():
            break
        try:
            if conn is None:
                conn = conn_cls(host, port, timeout=timeout)
            start = time.perf_counter()
            conn.request("GET", path, headers={"User-Agent": "bdu-load-test"})
            resp = conn.getresponse()
            resp.read()
            stats.ok(resp.status, time.perf_counter() - start)
            if resp.getheader("Connection", "").lower() == "close":
                conn.close()
                conn = None
        except Exception as exc:  # noqa: BLE001
            stats.fail(type(exc).__name__)
            if conn is not None:
                conn.close()
            conn = None
            time.sleep(0.2)
    if conn is not None:
        conn.close()


def main():
    args = parse_args()
    domain = args.domain or input("Nhap ten mien (vd: bdutuhoc.id.vn): ").strip()
    if "://" not in domain:
        domain = "http://" + domain
    url = urlparse(domain)
    scheme = url.scheme or "http"
    host = url.hostname
    port = url.port or (443 if scheme == "https" else 80)
    paths = [p.strip() if p.strip().startswith("/") else "/" + p.strip()
             for p in args.paths.split(",") if p.strip()]

    print(f"Gui tai toi {scheme}://{host}:{port} {paths}")
    print(f"{args.threads} luong song song trong {args.minutes:g} phut. Ctrl+C de dung.\n")

    stats = Stats()
    stop = threading.Event()
    threads = [threading.Thread(target=worker, daemon=True,
                                args=(scheme, host, port, paths, args.timeout, stop, stats))
               for _ in range(args.threads)]
    for t in threads:
        t.start()

    started = time.time()
    end = started + args.minutes * 60
    total = 0
    try:
        while time.time() < end:
            time.sleep(5)
            count, lat_sum, codes, errors = stats.snapshot_and_reset()
            total += count
            ok_count = sum(codes.values())
            avg_ms = (lat_sum / ok_count * 1000) if ok_count else 0
            elapsed = int(time.time() - started)
            code_text = " ".join(f"{c}:{n}" for c, n in sorted(codes.items())) or "-"
            err_text = " ".join(f"{e}:{n}" for e, n in errors.items()) or "-"
            print(f"[{elapsed // 60:02d}:{elapsed % 60:02d}] {count / 5:6.0f} req/s | "
                  f"tb {avg_ms:6.0f} ms | ma {code_text} | loi {err_text}")
    except KeyboardInterrupt:
        print("\nDang dung...")
    stop.set()
    for t in threads:
        t.join(timeout=args.timeout + 1)
    print(f"Xong. Tong cong {total} request.")


if __name__ == "__main__":
    main()