"""Thử kết nối NEO API: lấy JWT rồi gọi 1 API chỉ đọc (snapshot VN30).

Chạy:  python scripts/test_neo_login.py
Đọc NEO_USERNAME / NEO_PASSWORD từ biến môi trường hoặc tệp .env; nếu thiếu
thì hỏi mật khẩu ẩn (getpass). Không in token, không đặt lệnh.
"""
import getpass
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_env(path=ROOT / ".env"):
    # Đọc .env tối giản (KEY=VALUE), không ghi đè biến môi trường đã có
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def call(url, method="GET", body=None, token=None):
    headers = {"Content-Type": "application/json",
               "x-device": "uit-neo-test", "x-devicetype": "chrome",  # server chỉ nhận: ios, android, chrome, opera, firefox, edge
               # Cloudflare chặn UA mặc định "Python-urllib" (error code 1010)
               "User-Agent": "uit-neo-student-project/0.1"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"raw": raw[:300]}
    except urllib.error.URLError as e:
        return None, {"error": str(e.reason)}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    load_env()
    auth_url = os.getenv("NEO_AUTH_URL", "https://external.vpbanks.com.vn/auth/token")
    base = os.getenv("NEO_BASE_URL", "https://neoapi.vpbanks.com.vn/neo-api").rstrip("/")
    user = os.getenv("NEO_USERNAME") or input("Tên đăng nhập (số lưu ký): ").strip()
    pwd = os.getenv("NEO_PASSWORD") or getpass.getpass("Mật khẩu (ẩn): ")

    print("1) Đăng nhập", auth_url)
    status, res = call(auth_url, "POST", {"username": user, "password": pwd})
    token = (res.get("data") or {}).get("access_token") if isinstance(res, dict) else None
    if not token:
        print(f"   THẤT BẠI  HTTP={status} code={res.get('code')} message={res.get('message') or res}")
        print("   Gợi ý: IABNOT001 = sai tài khoản/mật khẩu; lỗi kết nối/403 = có thể IP chưa whitelist.")
        return 1
    d = res["data"]
    print(f"   OK  token_type={d.get('token_type')} expires_in={d.get('expires_in')}s "
          f"investorType={d.get('investorType')}")

    url = f"{base}/stock/stockDetailByIndex?indexCode=VN30&pageSize=30"
    print("2) Gọi API đọc dữ liệu", url)
    status, res = call(url, token=token)
    if res.get("status") != 1:
        print(f"   THẤT BẠI  HTTP={status} code={res.get('code')} message={res.get('message') or res}")
        print("   Gợi ý: NEOINP000401/403 = tài khoản chưa được gán quyền NEO API hoặc IP chưa đăng ký.")
        return 1
    rows = (res.get("data") or {}).get("content") or []
    print(f"   OK  {len(rows)} mã, timestamp={res.get('timestamp')}")
    for r in rows[:5]:
        print(f"   {r.get('symbol'):<5} khớp={r.get('closePrice')}  "
              f"bid1={r.get('bidPrice1')}x{r.get('bidVol1')}  ask1={r.get('askPrice1')}x{r.get('askVol1')}")
    print("=> NEO API dùng được.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
