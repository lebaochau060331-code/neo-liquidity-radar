"""Kiểm thử bộ thu và lớp kết nối bằng đối tượng giả: KHÔNG gọi mạng, KHÔNG đọc .env."""
import pytest
import requests

import src.neo_api.client as cm
from src.data.collector import FROZEN_ROUNDS, collect_once
from src.data.store import Store, load_status
from src.neo_api.client import NeoAPIError, NeoClient


# ---------- bộ thu ----------
class FakeAPI:
    def __init__(self, rows, session="LO"):
        self.rows, self.session = rows, session

    def market_status(self, _):
        return [{"marketStatus": self.session}]

    def stocks_by_index(self, _):
        return self.rows

    def index_detail(self, _):
        return []


def rows(n, px=100.0):
    return [{"symbol": f"S{i:02d}", "bidPrice1": str(px), "askPrice1": str(px + 1)} for i in range(n)]


def test_short_or_empty_response_is_not_ok(tmp_path):
    db = str(tmp_path / "t.db")
    collect_once(FakeAPI(rows(30)), Store(db))
    assert load_status(db)[1] == 1
    collect_once(FakeAPI([]), Store(db))  # API trả rỗng (TC4) -> phải báo lỗi, không ghi "OK"
    st = load_status(db)
    assert st[1] == 0 and "0/30" in st[2]


def test_frozen_data_flagged_only_in_continuous_session(tmp_path, monkeypatch):
    import itertools
    import src.data.collector as col
    tick = itertools.count()  # mỗi vòng 1 giây khác nhau (khóa chính là (mã, ts))
    monkeypatch.setattr(col, "now_vn", lambda: (lambda i: f"2026-11-16T10:{i // 60:02d}:{i % 60:02d}+07:00")(next(tick)))
    db = str(tmp_path / "t.db")
    store, state = Store(db), {}
    api = FakeAPI(rows(30), session="L")  # nghỉ trưa: dữ liệu đứng yên là bình thường
    for _ in range(FROZEN_ROUNDS + 2):
        collect_once(api, store, state=state)
    assert load_status(db)[1] == 1
    api.session = "LO"  # vòng đầu lưu lại 30 mã (đổi phiên), sau đó đứng yên FROZEN_ROUNDS vòng
    for _ in range(FROZEN_ROUNDS + 1):
        collect_once(api, store, state=state)
    st = load_status(db)
    assert st[1] == 0 and "treo" in st[2]
    api.rows = rows(30, px=101.0)  # giá đổi lại -> hết cảnh báo
    collect_once(api, store, state=state)
    assert load_status(db)[1] == 1


# ---------- lớp kết nối NeoClient ----------
class Resp:
    def __init__(self, status, body):
        self.status_code, self._body, self.text = status, body, str(body)
        self.headers = {"content-type": "application/json"}

    def json(self):
        return self._body


class FakeSession:
    """Thay requests.Session: trả lần lượt các phản hồi trong `gets`; đếm số lần đăng nhập."""
    def __init__(self, gets):
        self.gets, self.logins, self.headers = list(gets), 0, {}

    def post(self, *a, **k):
        self.logins += 1
        return Resp(200, {"data": {"access_token": f"tok{self.logins}", "expires_in": 28800}})

    def get(self, *a, **k):
        r = self.gets.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)  # load_env() đọc .env ở thư mục hiện hành -> thư mục trống, không chạm .env thật
    monkeypatch.setattr(cm.time, "sleep", lambda s: None)
    monkeypatch.setattr(cm, "public_ip", lambda: "1.2.3.4")  # không gọi mạng
    return NeoClient(username="u", password="p", min_interval=0)


OK = Resp(200, {"status": 1, "data": {"content": []}})


def test_relogin_once_on_401_without_code(client):
    client.s = FakeSession([Resp(401, {"message": "Unauthorized"}), OK])
    assert client.get("/x")["status"] == 1
    assert client.s.logins == 2  # đăng nhập ban đầu + đăng nhập lại sau 401


def test_ip_not_whitelisted_raises_clear_error(client):
    bad = Resp(401, {"code": "NEOINP000401", "message": "Unauthorized"})
    client.s = FakeSession([bad, bad])
    with pytest.raises(NeoAPIError, match="1.2.3.4") as e:
        client.get("/x")
    assert e.value.code == "NEOINP000401"


def test_server_error_retried_then_raises(client):
    client.s = FakeSession([Resp(500, {"message": "boom"})] * 3)
    with pytest.raises(NeoAPIError, match="boom"):
        client.get("/x")
    client.s = FakeSession([Resp(503, {"message": "busy"}), OK])  # lỗi tạm thời -> thử lại thành công
    assert client.get("/x")["status"] == 1


def test_network_error_gives_up_after_retries(client):
    client.s = FakeSession([requests.ConnectionError("down")] * 3)
    with pytest.raises(NeoAPIError, match="hết 3 lần thử"):
        client.get("/x")
