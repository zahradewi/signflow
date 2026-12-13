import json
import os
import sys

import certifi
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

LOCAL_URL = "mysql+pymysql://root:@127.0.0.1:3306/signflow"

for k in ("TIDB_HOST", "TIDB_USER", "TIDB_PASS"):
    if not os.environ.get(k):
        sys.exit(f"Isi dulu variabel {k}.")

REMOTE_URL = URL.create(
    "mysql+pymysql",
    username=os.environ["TIDB_USER"],
    password=os.environ["TIDB_PASS"],
    host=os.environ["TIDB_HOST"],
    port=4000,
    database="signflow",
)

src = create_engine(LOCAL_URL)
dst = create_engine(
    REMOTE_URL,
    connect_args={
        "ssl_ca": certifi.where(),
        "ssl_verify_cert": True,
        "ssl_verify_identity": True,
    },
)

TABLES = [
    ("gestures", ["gesture_id", "label", "kategori", "deskripsi", "status"]),
    ("translations", ["translation_id", "gesture_id", "bahasa", "teks_terjemahan"]),
    ("gesture_samples", ["sample_id", "gesture_id", "landmarks_json", "fitur_vector"]),
]
JSON_COLS = {"landmarks_json", "fitur_vector"}

with dst.connect() as d:
    if d.execute(text("SELECT COUNT(*) FROM gestures")).scalar() > 0:
        sys.exit("Database tujuan sudah berisi data. Dibatalkan.")

with src.connect() as s, dst.begin() as d:
    for table, cols in TABLES:
        rows = s.execute(text(f"SELECT {', '.join(cols)} FROM {table}")).mappings().all()
        data = []
        for r in rows:
            row = dict(r)
            for c in JSON_COLS & set(cols):
                if not isinstance(row[c], str):
                    row[c] = json.dumps(row[c])
            data.append(row)
        if data:
            ins = (
                f"INSERT INTO {table} ({', '.join(cols)}) "
                f"VALUES ({', '.join(':' + c for c in cols)})"
            )
            for i in range(0, len(data), 20):
                d.execute(text(ins), data[i : i + 20])
        print(f"{table}: {len(data)} baris")
print("Selesai.")