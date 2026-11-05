"""Lớp kết nối NEO API (VPBankS): đăng nhập JWT, gọi REST có giới hạn tần suất, thử lại khi lỗi mạng.

CHỈ dùng các API đọc dữ liệu. Dự án KHÔNG gọi đặt/sửa/hủy lệnh (lệnh qua API là lệnh thật).
"""
import logging
import os
import threading
import time
import urllib.request

import requests

log = logging.getLogger(__name__)

HEADERS = {
    "Content-Type": "application/json",
    "x-device": "uit-neo-radar",
    "x-devicetype": "chrome",  # server chỉ nhận: ios, android, chrome, opera, firefox, edge
    "User-Agent": "uit-neo-radar/0.1",  # Cloudflare chặn UA mặc định của thư viện (error 1010)
}


class NeoAPIError(Exception):
    def __init__(self, msg, code=None, http=None):
        super().__init__(msg)
        self.code, self.http = code, http


def public_ip():
    try:
        return urllib.request.urlopen("https://api.ipify.org", timeout=5).read().decode()
    except OSError:
        return "không xác định"


def load_env(path=".env"):
    """Đọc .env tối giản (KEY=VALUE), không ghi đè biến môi trường đã có."""
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip("'\""))


class NeoClient:
    def __init__(self, username=None, password=None, base_url=None, auth_url=None, min_interval=0.25):
        load_env()
        self.username = username or os.environ["NEO_USERNAME"]
        self._password = password or os.environ["NEO_PASSWORD"]
        self.base = (base_url or os.getenv("NEO_BASE_URL", "https://neoapi.vpbanks.com.vn/neo-api")).rstrip("/")
        self.auth_url = auth_url or os.getenv("NEO_AUTH_URL", "https://external.vpbanks.com.vn/auth/token")
        self.min_interval = min_interval  # 0.25s ~ 4 req/s < giới hạn 5 req/s
        self._token, self._exp, self._last = None, 0.0, 0.0
        self._lock = threading.Lock()
        self.s = requests.Session()
        self.s.headers.update(HEADERS)

    # ---- xác thực ----
    def login(self):
        r = self.s.post(self.auth_url, json={"username": self.username, "password": self._password}, timeout=15)
        body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        data = body.get("data") or {}
        if not data.get("access_token"):
            raise NeoAPIError(f"Đăng nhập thất bại: {body.get('message') or r.text[:200]}", body.get("code"), r.status_code)
        self._token = data["access_token"]
        # Docs ghi 3h nhưng thực tế trả 8h -> đọc expires_in, làm mới sớm 5 phút
        self._exp = time.time() + int(data.get("expires_in", 10800)) - 300
        log.info("Đăng nhập NEO API thành công, token hết hạn sau %ss", data.get("expires_in"))
        return self._token

    @property
    def token(self):
        if not self._token or time.time() >= self._exp:
            self.login()
        return self._token

    # ---- gọi REST ----
    def get(self, path, retries=3, **params):
        for attempt in range(1, retries + 1):
            with self._lock:  # rate limit đơn giản: khoảng cách tối thiểu giữa 2 request
                wait = self._last + self.min_interval - time.time()
                if wait > 0:
                    time.sleep(wait)
                self._last = time.time()
            try:
                r = self.s.get(self.base + path, params=params,
                               headers={"Authorization": f"Bearer {self.token}"}, timeout=15)
            except requests.RequestException as e:
                log.warning("Lỗi mạng %s (lần %d/%d): %s", path, attempt, retries, e)
                time.sleep(2 ** attempt)
                continue
            try:
                body = r.json()
            except ValueError:
                body = {"message": r.text[:200]}
            if body.get("status") == 1:
                return body
            code = body.get("code")
            # Token hỏng/hết hạn: server trả HTTP 401 với body {"message":"Unauthorized"} (KHÔNG có code);
            # IP chưa whitelist: body có code NEOINP000401. Nhận diện cả hai.
            unauthorized = r.status_code == 401 or code == "NEOINP000401"
            if unauthorized and attempt == 1:
                self._token = None  # đăng nhập lại 1 lần rồi thử lại
                continue
            if unauthorized:
                raise NeoAPIError(f"401 Unauthorized. IP hiện tại {public_ip()} có thể chưa nằm trong IP whitelist "
                                  "đã khai trên trang NEO API.", code, r.status_code)
            if r.status_code >= 500 and attempt < retries:
                time.sleep(2 ** attempt)
                continue
            raise NeoAPIError(f"{path}: {body.get('message')}", code, r.status_code)
        raise NeoAPIError(f"{path}: hết {retries} lần thử")

    # ---- endpoint dùng trong dự án ----
    def stocks_by_index(self, index_code="VN30"):
        return self.get("/stock/stockDetailByIndex", indexCode=index_code, pageSize=1000)["data"]["content"]

    def index_detail(self, index_code="VN30"):
        return self.get("/market/marketIndexDetail", indexCode=index_code)["data"]

    def market_status(self, market_code="HOSE"):
        return self.get("/market/marketStatus", marketCode=market_code)["data"]
