"""API chỉ đọc cho Ra-đa VN30 + phục vụ giao diện React đã build (frontend/dist).
Chạy: uvicorn backend.main:app --host 127.0.0.1 --port 8000   (mở http://127.0.0.1:8000, tài liệu API: /docs)
Không có endpoint nào gọi NEO API hay gửi lệnh."""
import os
from datetime import date
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.radar import NoData, Radar

app = FastAPI(title="Ra-đa Thanh khoản VN30", description="API chỉ đọc dữ liệu đã lưu trong neo.db")
app.add_middleware(GZipMiddleware, minimum_size=1000)
radar = Radar(os.getenv("NEO_DB", "data/neo.db"))


@app.exception_handler(NoData)
def no_data(_, e):
    return JSONResponse(status_code=503, content={"detail": str(e), "code": "NO_DATA"})


@app.get("/api/status")
def status():
    return radar.status()


@app.get("/api/days")
def days():
    return radar.days()


@app.get("/api/day/{day}")
def day(day: date, window: int = Query(60, ge=20, le=240), z: float = Query(3.0, ge=1.0, le=6.0),
        k: int = Query(3, ge=1, le=10)):
    try:
        return radar.day(day, window, z, k)
    except KeyError:
        raise HTTPException(404, f"Không có dữ liệu ngày {day}")


@app.get("/api/hours")
def hours():
    return radar.hours()


@app.get("/api/validation")
def validation():
    return radar.validation()


@app.get("/api/quality")
def quality():
    return radar.quality()


DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="web")
