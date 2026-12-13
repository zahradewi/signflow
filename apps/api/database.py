import os

import certifi
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Lokal (XAMPP) jika DATABASE_URL tidak diatur
DATABASE_URL = os.getenv(
    "DATABASE_URL", "mysql+pymysql://root:@127.0.0.1:3306/signflow"
)

connect_args = {}
if os.getenv("DB_SSL") == "1":  # dipakai untuk database online (TiDB)
    connect_args = {
        "ssl_ca": certifi.where(),
        "ssl_verify_cert": True,
        "ssl_verify_identity": True,
    }

engine = create_engine(
    DATABASE_URL, pool_pre_ping=True, pool_recycle=280, connect_args=connect_args
)
SessionLocal = sessionmaker(bind=engine, autoflush=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()