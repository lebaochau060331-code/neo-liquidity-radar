"""Kiểm thử backend (radar + API) trên CSDL tổng hợp nhỏ trong thư mục tạm, không đọc data/neo.db."""
from datetime import date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

import backend.main as main
from backend.radar import NoData, Radar
from src.data.store import Store

DAY = date(2026, 11, 16)


def neo_row(sym, bid=20000.0, ask=20050.0, vol=1000):
    return dict(symbol=sym, bidPrice1=str(bid), bidPrice2=bid - 50, bidPrice3=bid - 100, bidVol1=vol, bidVol2=500, bidVol3=500,
                askPrice1=str(ask), askPrice2=ask + 50, askPrice3=ask + 100, askVol1=vol, askVol2=500, askVol3=500,
                closePrice=bid, foreignBuyValue=3e9, foreignSellValue=1e9, foreignRemain=50, foreignRoom=100)


@pytest.fixture
def db(tmp_path):
    path = tmp_path / "neo.db"
    s = Store(str(path))
    t0 = datetime(2026, 11, 16, 9, 15)
    for i in range(60):  # 5 phút LO; 3 quan sát cuối của AAA spread giãn mạnh -> cảnh báo "Spread giãn"
        ts = (t0 + timedelta(seconds=5 * i)).isoformat()
        wide = i >= 57
        s.save_stocks(ts, "LO", [neo_row("AAA", ask=20300.0 if wide else 20050.0, vol=1000 + i),
                                 neo_row("BBB", vol=2000 + i)])
    s.save_stocks("2026-11-13T09:05:00", "ATO", [neo_row("AAA", vol=7)])  # ngày chỉ có ATO, chưa vào LO
    s.save_index("2026-11-16T09:16:00", "LO", [dict(indexCode="VN30", indexValue=1850, indexPercentChange=0.4,
                                                    advances=20, declines=8, noChange=2, indexTime="09:16:00")])
    s.set_status(True, "OK")
    s.db.close()
    return str(path)


def test_day_bundle_replay_snapshot_and_alert(db):
    b = Radar(db).day(DAY)
    C = {c: i + 1 for i, c in enumerate(b["cols"])}
    assert b["minutes"] == list(range(555, 560))       # 9:15..9:19, theo phút
    last = b["snap"]["AAA"][-1]
    assert last[0] == 559 and last[C["flags"]] & 1   # bit0 = spread giãn bất thường
    assert not b["snap"]["BBB"][-1][C["flags"]]
    assert b["snap"]["AAA"][0][C["flags"]] == 0      # đầu phiên chưa có cảnh báo -> phát lại thấy khác cuối phiên
    assert b["index"][0][1] == 1850 and b["t_lo"] == "09:19:55"


def test_stricter_k_removes_alert(db):
    b = Radar(db).day(DAY, k=4)                       # spread giãn chỉ kéo dài 3 quan sát
    C = {c: i + 1 for i, c in enumerate(b["cols"])}
    assert not b["snap"]["AAA"][-1][C["flags"]]


def test_day_without_lo_has_empty_snapshot(db):
    b = Radar(db).day(date(2026, 11, 13))
    assert b["snap"] == {} and b["minutes"] == [] and b["t_lo"] is None


def test_missing_db_raises_nodata(tmp_path):
    with pytest.raises(NoData):
        Radar(str(tmp_path / "none.db")).status()


@pytest.fixture
def client(db, monkeypatch):
    monkeypatch.setattr(main, "radar", Radar(db))
    return TestClient(main.app)


def test_api_endpoints(client):
    s = client.get("/api/status").json()
    assert s["day"] == "2026-11-16" and s["collector"]["ok"] and s["index"]["value"] == 1850
    assert client.get("/api/days").json() == ["2026-11-16", "2026-11-13"]
    assert client.get("/api/day/2026-11-16?window=30&z=2.5&k=2").json()["window"] == 30
    assert client.get("/api/day/2026-01-01").status_code == 404
    assert client.get("/api/day/2026-11-16?window=5").status_code == 422
    for p in ("/api/hours", "/api/validation", "/api/quality"):
        assert client.get(p).status_code == 200, p


def test_api_without_db_returns_503(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "radar", Radar(str(tmp_path / "none.db")))
    r = TestClient(main.app).get("/api/status")
    assert r.status_code == 503 and r.json()["code"] == "NO_DATA"
