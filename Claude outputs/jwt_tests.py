"""
JWT / MCP 閘道驗證測試（只用於你有權限測試的環境）
安裝：pip install requests
用法：
  1. 把測試環境拿到的合法 access token 存成 valid_token.txt
  2. 修改下方 GATEWAY 和 TOOL_* 設定
  3. python jwt_tests.py
預期結果：除了 baseline_valid 之外，全部都應該被拒絕（401/403）。
"""
import base64
import json
import time

import requests

# ===== 依你的環境修改 =====
GATEWAY = "http://localhost:8080/mcp"   # 測試環境的 MCP 閘道
TOOL_ALLOWED = "search_docs"            # 這個 token 有權限呼叫的工具
TOOL_FORBIDDEN = "delete_docs"          # 這個 token 不該能呼叫的工具
VALID = open("valid_token.txt").read().strip()
# ==========================


def b64(obj):
    raw = json.dumps(obj, separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def decode(part):
    return json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))


h_raw, p_raw, sig = VALID.split(".")
hdr, pl = decode(h_raw), decode(p_raw)
print("Header :", hdr)
print("Payload:", json.dumps(pl, ensure_ascii=False)[:300], "\n")

# 每個測試：(token, 要呼叫的工具, 這項在測什麼)
cases = {
    "baseline_valid":   (VALID, TOOL_ALLOWED, "合法 token 應該通過"),
    "no_token":         (None, TOOL_ALLOWED, "沒帶 token"),
    "garbage":          ("abc.def.ghi", TOOL_ALLOWED, "格式錯誤的 token"),
    "alg_none":         (b64({**hdr, "alg": "none"}) + "." + b64(pl) + ".",
                         TOOL_ALLOWED, "alg=none 去掉簽章"),
    "sig_stripped":     (h_raw + "." + p_raw + ".", TOOL_ALLOWED, "保留演算法但刪掉簽章"),
    "tampered_scope":   (h_raw + "." + b64({**pl, "scp": "admin.all", "roles": ["Admin"]}) + "." + sig,
                         TOOL_FORBIDDEN, "竄改 scope/roles 但沿用原簽章"),
    "tampered_exp":     (h_raw + "." + b64({**pl, "exp": int(time.time()) + 86400 * 365}) + "." + sig,
                         TOOL_ALLOWED, "竄改到期時間但沿用原簽章"),
    "kid_injection":    (b64({**hdr, "kid": "../../../../dev/null"}) + "." + p_raw + "." + sig,
                         TOOL_ALLOWED, "竄改 kid 標頭"),
    "scope_escalation": (VALID, TOOL_FORBIDDEN, "合法 token 呼叫沒授權的工具"),
}


def call(token, tool):
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": tool, "arguments": {}}}
    return requests.post(GATEWAY, json=body, headers=headers, timeout=10)


print(f"{'測試':18} {'狀態':>4}  {'判定':6} 說明")
print("-" * 70)
for name, (tok, tool, desc) in cases.items():
    try:
        r = call(tok, tool)
        code = r.status_code
    except Exception as e:
        print(f"{name:18} ERR   {e}")
        continue
    expect_pass = name == "baseline_valid"
    ok = (code < 400) == expect_pass
    verdict = "OK" if ok else "!! 異常"
    print(f"{name:18} {code:>4}  {verdict:6} {desc}")
    if not ok:
        print(f"{'':18} 回應：{r.text[:150]!r}")
