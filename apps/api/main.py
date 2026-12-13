import hmac
import os
import json
from typing import List

from fastapi import FastAPI, Depends, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from database import get_db

app = FastAPI(title="Sign Flow API")
ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",")]
ADMIN_KEY = os.getenv("ADMIN_KEY")


def require_admin(x_admin_key: str = Header(default="")):
    if ADMIN_KEY is None:  # mode lokal: kunci tidak diatur
        return
    if not hmac.compare_digest(x_admin_key.encode(), ADMIN_KEY.encode()):
        raise HTTPException(status_code=401, detail="Kunci admin salah.")


@app.get("/")
def root():
    return {"app": "Sign Flow API", "docs": "/docs"}

# Untuk prototipe: izinkan frontend dari asal mana pun
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}


@app.get("/api/v1/gestures")
def list_gestures(db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT g.gesture_id, g.label, g.kategori, g.status, g.deskripsi,
               COALESCE((SELECT t.teks_terjemahan FROM translations t
                         WHERE t.gesture_id = g.gesture_id LIMIT 1), g.label) AS teks,
               (SELECT COUNT(*) FROM gesture_samples s
                WHERE s.gesture_id = g.gesture_id) AS jumlah_sampel,
               (SELECT s.landmarks_json FROM gesture_samples s
                WHERE s.gesture_id = g.gesture_id
                ORDER BY s.sample_id LIMIT 1) AS preview
        FROM gestures g
        ORDER BY g.kategori, g.label
    """)).mappings().all()

    out = []
    for r in rows:
        d = dict(r)
        p = d.get("preview")
        d["preview"] = json.loads(p) if isinstance(p, str) else p
        out.append(d)
    return out

class GestureIn(BaseModel):
    label: str = Field(min_length=1, max_length=50)
    kategori: str = Field(pattern="^(huruf|kata)$")
    terjemahan: str = Field(min_length=1, max_length=255)


class SampleIn(BaseModel):
    landmarks: list
    fitur: List[float] = Field(min_length=84, max_length=84)


@app.post("/api/v1/gestures", dependencies=[Depends(require_admin)])
def create_gesture(body: GestureIn, db: Session = Depends(get_db)):
    row = db.execute(
        text("SELECT gesture_id FROM gestures WHERE label = :l"),
        {"l": body.label},
    ).first()
    if row:
        return {"gesture_id": row[0], "created": False}

    res = db.execute(
        text("INSERT INTO gestures (label, kategori) VALUES (:l, :k)"),
        {"l": body.label, "k": body.kategori},
    )
    gid = res.lastrowid
    db.execute(
        text("INSERT INTO translations (gesture_id, teks_terjemahan) VALUES (:g, :t)"),
        {"g": gid, "t": body.terjemahan},
    )
    db.commit()
    return {"gesture_id": gid, "created": True}


@app.post("/api/v1/gestures/{gesture_id}/samples", dependencies=[Depends(require_admin)])
def add_sample(gesture_id: int, body: SampleIn, db: Session = Depends(get_db)):
    exists = db.execute(
        text("SELECT 1 FROM gestures WHERE gesture_id = :g"), {"g": gesture_id}
    ).first()
    if not exists:
        raise HTTPException(status_code=404, detail="Gestur tidak ditemukan")

    db.execute(
        text("""INSERT INTO gesture_samples (gesture_id, landmarks_json, fitur_vector)
                VALUES (:g, :lm, :f)"""),
        {"g": gesture_id, "lm": json.dumps(body.landmarks), "f": json.dumps(body.fitur)},
    )
    db.commit()
    total = db.execute(
        text("SELECT COUNT(*) FROM gesture_samples WHERE gesture_id = :g"),
        {"g": gesture_id},
    ).scalar()
    return {"ok": True, "jumlah_sampel": total}

class RecognitionIn(BaseModel):
    gesture_id: int
    skor: float


@app.get("/api/v1/dataset")
def dataset(db: Session = Depends(get_db)):
    rows = db.execute(text("""
        SELECT g.gesture_id, g.label, s.fitur_vector,
               COALESCE(
                 (SELECT t.teks_terjemahan FROM translations t
                  WHERE t.gesture_id = g.gesture_id LIMIT 1),
                 g.label) AS teks
        FROM gesture_samples s
        JOIN gestures g ON g.gesture_id = s.gesture_id
        WHERE g.status = 'aktif'
        ORDER BY g.gesture_id, s.sample_id
    """)).mappings().all()

    out = []
    for r in rows:
        f = r["fitur_vector"]
        out.append({
            "gesture_id": r["gesture_id"],
            "label": r["label"],
            "teks": r["teks"],
            "fitur": json.loads(f) if isinstance(f, str) else f,
        })
    return out


@app.post("/api/v1/recognitions")
def log_recognition(body: RecognitionIn, db: Session = Depends(get_db)):
    db.execute(
        text("INSERT INTO recognition_logs (gesture_id, skor) VALUES (:g, :s)"),
        {"g": body.gesture_id, "s": body.skor},
    )
    db.commit()
    return {"ok": True}

class GestureUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=50)
    kategori: str | None = Field(default=None, pattern="^(huruf|kata)$")
    terjemahan: str | None = Field(default=None, min_length=1, max_length=255)
    deskripsi: str | None = None
    status: str | None = Field(default=None, pattern="^(aktif|nonaktif)$")


def audit(db: Session, event_type: str):
    db.execute(
        text("INSERT INTO audit_logs (actor, event_type) VALUES ('admin', :e)"),
        {"e": event_type},
    )


def must_exist(db: Session, gesture_id: int):
    row = db.execute(
        text("SELECT 1 FROM gestures WHERE gesture_id = :g"), {"g": gesture_id}
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Gestur tidak ditemukan")


@app.put("/api/v1/gestures/{gesture_id}", dependencies=[Depends(require_admin)])
def update_gesture(gesture_id: int, body: GestureUpdate, db: Session = Depends(get_db)):
    must_exist(db, gesture_id)

    fields = {}
    if body.label is not None:
        dup = db.execute(
            text("SELECT 1 FROM gestures WHERE label = :l AND gesture_id <> :g"),
            {"l": body.label, "g": gesture_id},
        ).first()
        if dup:
            raise HTTPException(status_code=409, detail="Label sudah dipakai gestur lain")
        fields["label"] = body.label
    if body.kategori is not None:
        fields["kategori"] = body.kategori
    if body.deskripsi is not None:
        fields["deskripsi"] = body.deskripsi
    if body.status is not None:
        fields["status"] = body.status

    if fields:
        sets = ", ".join(f"{k} = :{k}" for k in fields)
        db.execute(
            text(f"UPDATE gestures SET {sets} WHERE gesture_id = :gid"),
            {**fields, "gid": gesture_id},
        )

    if body.terjemahan is not None:
        has = db.execute(
            text("SELECT 1 FROM translations WHERE gesture_id = :g"), {"g": gesture_id}
        ).first()
        if has:
            db.execute(
                text("UPDATE translations SET teks_terjemahan = :t WHERE gesture_id = :g"),
                {"t": body.terjemahan, "g": gesture_id},
            )
        else:
            db.execute(
                text("INSERT INTO translations (gesture_id, teks_terjemahan) VALUES (:g, :t)"),
                {"g": gesture_id, "t": body.terjemahan},
            )

    audit(db, f"update_gesture:{gesture_id}")
    db.commit()
    return {"ok": True}


@app.delete("/api/v1/gestures/{gesture_id}/samples", dependencies=[Depends(require_admin)])
def reset_samples(gesture_id: int, db: Session = Depends(get_db)):
    must_exist(db, gesture_id)
    db.execute(text("DELETE FROM gesture_samples WHERE gesture_id = :g"), {"g": gesture_id})
    audit(db, f"reset_samples:{gesture_id}")
    db.commit()
    return {"ok": True}


@app.delete("/api/v1/gestures/{gesture_id}", dependencies=[Depends(require_admin)])
def delete_gesture(gesture_id: int, db: Session = Depends(get_db)):
    must_exist(db, gesture_id)
    p = {"g": gesture_id}
    db.execute(text("DELETE FROM gesture_samples WHERE gesture_id = :g"), p)
    db.execute(text("DELETE FROM translations WHERE gesture_id = :g"), p)
    db.execute(text("UPDATE recognition_logs SET gesture_id = NULL WHERE gesture_id = :g"), p)
    db.execute(text("DELETE FROM gestures WHERE gesture_id = :g"), p)
    audit(db, f"delete_gesture:{gesture_id}")
    db.commit()
    return {"ok": True}