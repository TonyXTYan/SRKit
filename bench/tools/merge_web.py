"""Builds the final browser results from the runs whose rows were visible throughout (round 6).

    python3 tools/merge_web.py     (from bench/)

Chrome: WebGPU from the first run (no visibility log then; its kernel times agree with Safari's visible run and with
native Metal to within 25%), WebAssembly from the rerun with the visibility log. Safari: WebGPU and simd128 from the
second run (visible through those parts), plain WebAssembly from the third (visible throughout). Every source file is
kept beside the result.
"""
import json
R = "results/scale/"
def load(n): return json.load(open(R + n))
c1, cw = load("web-chrome-run1.json"), load("web-chrome-wasm.json")
s2, sp = load("web-safari-run2.json"), load("web-safari-plain.json")
def hidden(d): return sum(v["state"] == "hidden" for v in d.get("visibility", []))
chrome = dict(c1, wasm=cw["wasm"], visibility=cw.get("visibility"),
              sources={"gpu": "web-chrome-run1.json (no visibility log)", "wasm": f"web-chrome-wasm.json ({hidden(cw)} hidden events)"})
safari = dict(s2, wasm={"plain": sp["wasm"]["plain"], "simd128": s2["wasm"]["simd128"]}, visibility=[*s2["visibility"], *sp.get("visibility", [])],
              sources={"gpu": "web-safari-run2.json (visible through the GPU part)", "simd128": "web-safari-run2.json (visible through the simd128 part)", "plain": f"web-safari-plain.json ({hidden(sp)} hidden events)"})
for name, d in [("chrome", chrome), ("safari", safari)]:
    d["label"] = name
    json.dump(d, open(R + f"web-{name}.json", "w"), indent=1)
    print(name, d["sources"])
