"""Thử WebSocket NEO API: kết nối, auth bằng JWT, subscribe vài kênh, in tối đa vài message.

Chạy: python scripts/test_neo_ws.py   (đọc .env như test_neo_login.py; không in token)
"""
import asyncio
import json
import os
import sys

import websockets

sys.path.insert(0, os.path.dirname(__file__))
import test_neo_login as t  # tái dùng load_env + call

# Docs ghi ws://, nhưng thực tế ws:// bị chuyển hướng sang https nên chỉ wss:// dùng được
URLS = ["wss://neoapi.vpbanks.com.vn/stock-stream/broker"]


async def probe(url, token):
    print("==>", url)
    try:
        async with websockets.connect(url, open_timeout=10,
                                      user_agent_header="uit-neo-student-project/0.1") as ws:
            # Máy chủ không trả thông điệp auth (đã kiểm chứng 16/11) -> gửi sub ngay, không chờ
            await ws.send(json.dumps({"action": "auth", "data": token}))
            for ch, ids in [("marketSession", ["HOSE"]), ("marketInfo", ["VN30"]),
                            ("stockInfo", ["VPB", "HPG"])]:
                await ws.send(json.dumps({"type": "sub", "channel": ch, "listId": ids}))
            for _ in range(5):
                print("   msg:", repr(await asyncio.wait_for(ws.recv(), 15))[:300])  # khung nhị phân, chưa giải mã
        return True
    except asyncio.TimeoutError:
        print("   (hết 15s không có message — bình thường khi thị trường đóng cửa)")
        return True
    except Exception as e:
        print("   LỖI:", type(e).__name__, str(e)[:300])
        return False


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    t.load_env()
    s, r = t.call(os.environ["NEO_AUTH_URL"], "POST",
                  {"username": os.environ["NEO_USERNAME"], "password": os.environ["NEO_PASSWORD"]})
    token = (r.get("data") or {}).get("access_token")
    if not token:
        print("Đăng nhập thất bại:", r.get("code"), r.get("message"))
        return 1
    for url in URLS:
        if asyncio.run(probe(url, token)):
            break
    return 0


if __name__ == "__main__":
    sys.exit(main())
