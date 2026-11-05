"""Kịch bản lỗi TC1–TC7 (mục 7.2 báo cáo) chạy với NEO API thật. Cần .env và IP đã khai.
Chạy: python scripts/error_scenarios.py   (chỉ gọi API đọc dữ liệu; không in token)"""
import logging, os, sys, tempfile, time
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.stdout.reconfigure(encoding="utf-8")
logging.basicConfig(level=logging.ERROR)
from src.data import collector
from src.data.store import Store, load_status
from src.neo_api.client import NeoAPIError, NeoClient


def case(name, fn):
    t = time.time()
    try:
        print(f"[{name}] OK -> {fn()}  ({time.time() - t:.1f}s)")
    except NeoAPIError as e:
        print(f"[{name}] NeoAPIError code={e.code} http={e.http}: {e}  ({time.time() - t:.1f}s)")


db = os.path.join(tempfile.mkdtemp(), "t.db")
case("TC1 sai mật khẩu", lambda: NeoClient(password="sai-mat-khau").stocks_by_index())
case("TC2 mất kết nối", lambda: NeoClient(base_url="https://neoapi.invalid.example/neo-api").stocks_by_index())
c = NeoClient(); c.login(); c._token = "eyJhbGciOi.invalid.token"
case("TC3 token hỏng -> đăng nhập lại", lambda: f"{len(c.stocks_by_index())} mã")
case("TC4 tham số sai", lambda: c.get("/market/marketIndexDetail", indexCode="KHONGCO")["data"])
s = Store(db)
case("TC5a thu lần 1", lambda: collector.collect_once(c, s))
case("TC5b thu lần 2 (không đổi)", lambda: collector.collect_once(c, s))
print("[TC6] trạng thái kết nối:", load_status(db))
t = time.time()
for _ in range(10):
    c.market_status()
print(f"[TC7] 10 request -> {10 / (time.time() - t):.2f} req/s (giới hạn 5)")
