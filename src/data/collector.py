"""Bộ thu dữ liệu: cứ mỗi INTERVAL giây lấy snapshot sổ lệnh cả rổ VN30 + chỉ số VN30 và lưu SQLite.

Chạy: python -m src.data.collector [--interval 5] [--once]
Dùng REST (1 request cho cả 30 mã) vì WebSocket chưa xác nhận hoạt động; ~0.6 req/s << giới hạn 5 req/s.
"""
import argparse
import logging
import logging.handlers
import os
import sys
import time
from datetime import datetime

from src.data.store import VN_TZ, Store, now_vn
from src.neo_api.client import NeoAPIError, NeoClient

log = logging.getLogger("collector")
OPEN, CLOSE = (8, 55), (15, 5)  # cửa sổ thu (giờ VN), có dư đầu/cuối cho ATO/ATC
EXPECTED = {"VN30": 30}  # số mã phải có trong rổ; API trả thiếu/rỗng -> báo lỗi chứ không ghi "OK"
FROZEN_ROUNDS = 24  # ~2 phút phiên LO liên tục không mã nào thay đổi -> nghi dữ liệu treo (API không gửi giờ cập nhật)


def in_trading_window(dt):
    return dt.weekday() < 5 and OPEN <= (dt.hour, dt.minute) <= CLOSE


def collect_once(client, store, index_code="VN30", state=None):
    """Thu 1 vòng. `state` (dict) giữ số vòng LO liên tiếp không có thay đổi giữa các lần gọi."""
    state = {} if state is None else state
    ts = now_vn()
    session = (client.market_status("HOSE") or [{}])[0].get("marketStatus", "")
    rows = client.stocks_by_index(index_code) or []
    n_stock = store.save_stocks(ts, session, rows)
    n_index = store.save_index(ts, session, client.index_detail(index_code))
    log.info("%s phiên=%s  lưu %d mã, %d chỉ số", ts, session, n_stock, n_index)
    # Nghỉ trưa/ngoài LO không đổi là bình thường; chỉ đếm vòng "đứng yên" trong phiên khớp lệnh liên tục
    state["idle"] = state.get("idle", 0) + 1 if session == "LO" and n_stock == 0 else 0
    got, want = sum(1 for r in rows if r.get("symbol")), EXPECTED.get(index_code)
    if want and got < want:
        ok, msg = False, f"API chỉ trả {got}/{want} mã {index_code} (phiên {session})"
    elif state["idle"] >= FROZEN_ROUNDS:
        ok, msg = False, f"Nghi dữ liệu treo: {state['idle']} vòng liên tiếp trong phiên LO không mã nào thay đổi"
    else:
        ok, msg = True, f"OK - phiên {session}, {n_stock} mã thay đổi"
    if not ok:
        log.warning(msg)
    store.set_status(ok, msg)
    return n_stock, n_index


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--interval", type=float, default=5)
    ap.add_argument("--db", default="data/neo.db")
    ap.add_argument("--once", action="store_true", help="thu 1 lần rồi thoát (kiểm tra nhanh)")
    ap.add_argument("--anytime", action="store_true", help="bỏ qua giới hạn giờ giao dịch")
    a = ap.parse_args()

    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")  # log tiếng Việt trên console Windows
    os.makedirs(os.path.dirname(a.db) or ".", exist_ok=True)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.StreamHandler(),  # log xoay vòng: tối đa 4 tệp x 5 MB
                                  logging.handlers.RotatingFileHandler("collector.log", maxBytes=5_000_000,
                                                                       backupCount=3, encoding="utf-8")])
    client, store = NeoClient(), Store(a.db)
    errors, state = 0, {}
    while True:
        if a.once or a.anytime or in_trading_window(datetime.now(VN_TZ)):
            try:
                collect_once(client, store, state=state)
                errors = 0
            except NeoAPIError as e:
                errors += 1
                log.error("NEO API lỗi (%s lần liên tiếp): %s", errors, e)
                store.set_status(False, f"Lỗi NEO API ({e.code}): {e}")
            except Exception as e:  # mất mạng, JSON hỏng... -> ghi log rồi chạy tiếp, không để bộ thu chết
                errors += 1
                log.exception("Lỗi không mong đợi (%s lần liên tiếp)", errors)
                store.set_status(False, f"Lỗi kết nối/dữ liệu: {type(e).__name__}: {str(e)[:150]}")
            if a.once:
                break
            time.sleep(a.interval if errors == 0 else min(60, a.interval * 2 ** errors))
        else:
            time.sleep(60)  # ngoài giờ giao dịch


if __name__ == "__main__":
    main()
