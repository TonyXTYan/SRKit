"""Serves bench/web for the browser benchmark with the headers that make a page cross-origin isolated (finer
performance.now()), the wasm builds from ../target, GET /sysmon (tools/sysmon.sh: JSON, with "risky": true when it
exits 3) and POST /result?name=<label> (writes ../results/scale/web-<label>.json).

    python3 -I web/server.py [port]        (from bench/)
"""
import http.server, json, os, subprocess, sys, urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
BENCH = os.path.dirname(ROOT)
WASM = {
    "/wasm/plain.wasm": "target/wasm32-unknown-unknown/release/srkit_bench.wasm",
    "/wasm/simd128.wasm": "target-simd/wasm32-unknown-unknown/release/srkit_bench.wasm",
}


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass

    def send_json(self, obj):
        b = json.dumps(obj).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == "/sysmon":
            p = subprocess.run(["bash", "tools/sysmon.sh"], cwd=BENCH, capture_output=True, text=True)
            s = json.loads(p.stdout)
            s["risky"] = p.returncode == 3
            return self.send_json(s)
        if u.path in WASM:
            b = open(os.path.join(BENCH, WASM[u.path]), "rb").read()
            self.send_response(200)
            self.send_header("Content-Type", "application/wasm")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            return self.wfile.write(b)
        return super().do_GET()

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        name = urllib.parse.parse_qs(u.query).get("name", ["web"])[0].replace("/", "_")
        body = self.rfile.read(int(self.headers["Content-Length"]))
        os.makedirs(os.path.join(BENCH, "results/scale"), exist_ok=True)
        with open(os.path.join(BENCH, f"results/scale/web-{name}.json"), "w") as f:
            f.write(json.dumps(json.loads(body), indent=1) + "\n")
        print(f"result {name}: {len(body)} bytes", flush=True)
        self.send_json({"ok": True})


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
print(f"http://localhost:{port}/", flush=True)
http.server.ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
