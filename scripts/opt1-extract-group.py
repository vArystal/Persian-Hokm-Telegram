#!/usr/bin/env python3
"""OPT-1 route-group extractor.

Usage: python3 scripts/opt1-extract-group.py <group-name> <path> [<path>...]

Moves the route registrations for the given paths out of
artifacts/api-server/src/routes/hokm.ts into
artifacts/api-server/src/routes/hokm/<group-name>.ts, wrapped in

    export function register<Group>Routes(router: IRouter) { ... }

hokm.ts gets the matching `register<Group>Routes(router);` call in place
of the first extracted route block. Route bodies move byte-identical.
The new module's import block is computed mechanically: every
identifier in the moved body is mapped either to an export of
./hokm/shared.ts or to the same external module hokm.ts imported it
from (paths adjusted one level deeper).
"""
import re
import sys
from collections import defaultdict

REPO = "/app/conversations/6aa26dcb5d5b4135ae6b636e/hokm-project/Persian-Hokm-Telegram"
HOKM = f"{REPO}/artifacts/api-server/src/routes/hokm.ts"
SHARED = f"{REPO}/artifacts/api-server/src/routes/hokm/shared.ts"
GROUP = sys.argv[1]
PATHS = list(sys.argv[2:])
assert PATHS, "no paths given"


def analyze(lines):
    out = []
    in_block = False
    for line in lines:
        stripped = []
        i = 0
        state = "code"
        interp_depth = 0
        while i < len(line):
            c = line[i]
            nxt = line[i + 1] if i + 1 < len(line) else ""
            if in_block:
                if c == "*" and nxt == "/":
                    in_block = False
                    i += 2
                    continue
                i += 1
                continue
            if state == "code":
                if c == "/" and nxt == "/":
                    break
                if c == "/" and nxt == "*":
                    in_block = True
                    i += 2
                    continue
                if c == '"':
                    state = "dq"
                    i += 1
                    continue
                if c == "'":
                    state = "sq"
                    i += 1
                    continue
                if c == "`":
                    state = "bt"
                    i += 1
                    continue
                stripped.append(c)
                i += 1
                continue
            if state == "bt":
                # keep ${...} interpolation bodies so identifiers inside
                # template literals count as used imports; literal text is
                # dropped (it must not affect the depth counters)
                if c == "$" and nxt == "{":
                    state = "interp"
                    interp_depth = 0
                    stripped.append("${")
                    i += 2
                    continue
                if c == "`":
                    state = "code"
                i += 1
                continue
            if state == "interp":
                if c == "{":
                    interp_depth += 1
                elif c == "}":
                    if interp_depth == 0:
                        stripped.append(c)
                        state = "bt"
                        i += 1
                        continue
                    interp_depth -= 1
                elif c == "`":
                    # interpolation cannot span a closing backtick; safety
                    state = "code"
                stripped.append(c)
                i += 1
                continue
            if c == "\\":
                i += 2
                continue
            if state == "dq" and c == '"':
                state = "code"
            if state == "sq" and c == "'":
                state = "code"
            i += 1
        out.append("".join(stripped))
    return out


raw = open(HOKM).read()
lines = raw.split("\n")
stripped = analyze(lines)

depth = 0
depths = []
for s in stripped:
    depths.append(depth)
    depth += s.count("(") - s.count(")") + s.count("{") - s.count("}")

ROUTE = re.compile(r"^router\.(get|post|put|patch|delete)\(")
segments = []
cur = None
for idx, s in enumerate(stripped):
    st = s.strip()
    if cur is None:
        if depths[idx] == 0 and ROUTE.match(st):
            cur = {"start": idx, "lines": [idx]}
    else:
        cur["lines"].append(idx)
        if depths[idx] + (s.count("(") - s.count(")") + s.count("{") - s.count("}")) == 0:
            segments.append(cur)
            cur = None
if cur:
    segments.append(cur)


def seg_route(seg):
    # NOTE: match on RAW lines — the lexer strips quote characters, so
    # stripped[] has no path strings left. Returns (METHOD, path).
    text = lines[seg["start"]]
    m = re.match(r'router\.(get|post|put|patch|delete)\(\s*"([^"]+)"', text)
    if m:
        return (m.group(1).upper(), m.group(2))
    mm = re.match(r"router\.(get|post|put|patch|delete)\(", text)
    method = mm.group(1).upper() if mm else None
    for l in seg["lines"][:6]:
        m = re.match(r'\s*"([^"]+)"', lines[l])
        if m and not m.group(1).startswith("router."):
            if "/" in m.group(1) or ":" in m.group(1):
                return (method, m.group(1))
    return (method, None)


# attach leading comment groups
consumed = set(l for s in segments for l in s["lines"])
for seg in segments:
    j = seg["start"] - 1
    while j >= 0 and j not in consumed:
        st = stripped[j].strip()
        if st == "" or st.startswith("//") or st.startswith("*") or st.startswith("/*"):
            seg["lines"].insert(0, j)
            consumed.add(j)
            j -= 1
        else:
            break

# CLI args are "METHOD path" pairs (e.g. "get /rooms"); bare arg = any method.
wanted = defaultdict(set)
for arg in PATHS:
    parts = arg.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() in ("get", "post", "put", "patch", "delete"):
        wanted[parts[1]].add(parts[0].upper())
    else:
        wanted[arg] = {"ANY"}

found = {}
for seg in segments:
    method, p = seg_route(seg)
    if p in wanted and (wanted[p] == {"ANY"} or method in wanted[p]):
        key = (method, p)
        assert key not in found, f"duplicate {key}"
        found[key] = seg

if GROUP == "list":
    for seg in segments:
        m, p = seg_route(seg)
        print(f"{m or '?':6s} {p}")
    print(len(segments), "routes")
    sys.exit(0)

missing = []
for p, methods in wanted.items():
    for meth in (methods if methods != {"ANY"} else {"ANY"}):
        if (meth, p) not in found and (meth if meth != "ANY" else None, p) not in found:
            if not any(k[1] == p for k in found):
                missing.append((meth, p))
assert not missing, f"routes not found in hokm.ts: {missing}"

# --- shared exports + external import map from hokm.ts ---
shared_src = open(SHARED).read()
shared_exports = set(re.findall(r"^export (?:async )?(?:function|const|let|type|class)\s+([A-Za-z_$][\w$]*)", shared_src, re.M))
shared_exports |= set(re.findall(r"^export \{ ([^}]+) \}", shared_src, re.M) and set() or set())

import_map = {}  # imported name -> module path
for m in re.finditer(r'^import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+"([^"]+)"', raw, re.M):
    names = [n.strip() for n in m.group(1).split(",")]
    names = [n[5:].strip() if n.startswith("type ") else n for n in names]
    names = [n.split(" as ")[-1] for n in names if n]
    for n in names:
        import_map[n] = m.group(2)

IMPORT_KEYWORDS = set("""const let var function return if else for while do switch case break continue
new typeof instanceof in of await async yield throw try catch finally class extends implements
import export default from as type interface enum namespace declare public private protected readonly
this super null undefined true false void never any unknown number string boolean object symbol
req res next console JSON Math Date Promise Set Map Array Object Error RegExp Number String Boolean
require module exports process Buffer globalThis Intl crypto""".split())

body_lines = []
for seg in sorted(found.values(), key=lambda s: s["start"]):
    for l in seg["lines"]:
        body_lines.append((l, lines[l]))

# identifiers used in the moved body
ident_re = re.compile(r"[A-Za-z_$][\w$]*")
used = set()
for _, text in body_lines:
    for ident in ident_re.findall(stripped[_[0]] if False else text):
        used.add(ident)
# strip strings from body for identifier scanning: use stripped source instead
used = set()
for l, _ in body_lines:
    for ident in ident_re.findall(stripped[l]):
        used.add(ident)

need_shared = sorted(n for n in used if n in shared_exports and n not in IMPORT_KEYWORDS)
need_external = defaultdict(set)
for n in sorted(used):
    if n in shared_exports or n in IMPORT_KEYWORDS:
        continue
    if n in import_map:
        need_external[import_map[n]].add(n)

def adjust(mod):
    if mod.startswith("."):
        return mod.replace("../", "../../", 1) if not mod.startswith("./") else "../" + mod[2:]
    return mod

imp_stmts = []
for mod in sorted(need_external):
    names = sorted(need_external[mod])
    imp_stmts.append(f'import {{ {", ".join(names)} }} from "{adjust(mod)}";')
if need_shared:
    imp_stmts.append("import {\n" + "".join(f"  {n},\n" for n in need_shared) + '} from "./shared";')
imp_stmts.append('import { type IRouter } from "express";')

fn_name = "register" + GROUP.replace("-", " ").title().replace(" ", "") + "Routes"
module = (
    f"// OPT-1 (ARCH-004): {GROUP} routes, extracted verbatim from\n"
    f"// routes/hokm.ts — bodies byte-identical; the route-registry baseline\n"
    f"// (scripts/route-registry-test.mjs) asserts the mounted surface is unchanged.\n\n"
    + "\n".join(imp_stmts)
    + f"\n\nexport function {fn_name}(router: IRouter) {{\n"
    + "\n".join(t for _, t in body_lines)
    + "\n}\n"
)
open(f"{REPO}/artifacts/api-server/src/routes/hokm/{GROUP}.ts", "w").write(module)

# --- rewrite hokm.ts: drop moved lines, insert register call at first position ---
moved_line_set = set(l for l, _ in body_lines)
first = min(moved_line_set)
new_lines = []
for i, l in enumerate(lines):
    if i == first:
        new_lines.append(f"{fn_name}(router);")
    if i in moved_line_set:
        continue
    new_lines.append(l)
text = "\n".join(new_lines)
# import the new module after the shared import
text = text.replace(
    '} from "./hokm/shared";',
    '} from "./hokm/shared";\nimport { ' + fn_name + ' } from "./hokm/' + GROUP + '";', 1)
open(HOKM, "w").write(text)
print(f"{GROUP}: moved {len(found)} routes, {len(body_lines)} lines; module {fn_name}")
for k in sorted(found):
    print("  ", k[0], k[1])
