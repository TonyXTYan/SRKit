"""Writes a Markdown reference for SRKit's Python binding from its type stubs (crates/srkit-py/python/srkit/*.pyi).

The stubs are the binding's typed surface, so the page needs no build of the extension module.

    python3 -I tools/pyi_to_md.py > out.md
"""
import ast
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
STUBS = ROOT / "crates" / "srkit-py" / "python" / "srkit"


def sig(node: ast.FunctionDef) -> str:
    args = ast.unparse(node.args)
    ret = f" -> {ast.unparse(node.returns)}" if node.returns else ""
    return f"{node.name}({args}){ret}"


def doc(node) -> str:
    d = ast.get_docstring(node)
    return d.strip() if d else ""


def public(name: str) -> bool:
    return not name.startswith("_")


def module_md(path: pathlib.Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    mod = "srkit" if path.stem == "__init__" else f"srkit.{path.stem}"
    out = [f"## `{mod}`", ""]
    if doc(tree):
        out += [doc(tree), ""]
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and public(node.name):
            out += [f"### `{node.name}`", "", "```python", sig(node), "```", ""]
            if doc(node):
                out += [doc(node), ""]
        elif isinstance(node, ast.ClassDef) and public(node.name):
            out += [f"### class `{node.name}`", ""]
            if doc(node):
                out += [doc(node), ""]
            members = []
            for m in node.body:
                if isinstance(m, ast.FunctionDef) and (public(m.name) or m.name == "__init__"):
                    is_prop = any(ast.unparse(d) == "property" for d in m.decorator_list)
                    line = f"- `{m.name}`" if is_prop else f"- `{sig(m).replace('self, ', '').replace('(self)', '()')}`"
                    if is_prop and m.returns:
                        line += f": `{ast.unparse(m.returns)}`"
                    if doc(m):
                        line += f": {doc(m).splitlines()[0]}"
                    members.append(line)
                elif isinstance(m, ast.AnnAssign) and isinstance(m.target, ast.Name) and public(m.target.id):
                    members.append(f"- `{m.target.id}`: `{ast.unparse(m.annotation)}`")
            out += members + [""]
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name) and public(node.target.id):
            out += [f"- `{node.target.id}`: `{ast.unparse(node.annotation)}`"]
    return out + [""]


def main() -> None:
    files = sorted(STUBS.glob("*.pyi"), key=lambda p: (p.stem != "__init__", p.stem))
    lines = [
        "# SRKit for Python",
        "",
        "Generated from the binding's type stubs. Install with `maturin develop --release` in `crates/srkit-py`;",
        "units and names follow the [conventions](conventions.html).",
        "",
    ]
    for f in files:
        lines += module_md(f)
    sys.stdout.write("\n".join(lines))


if __name__ == "__main__":
    main()
