import os

import certifi
import pymysql

c = pymysql.connect(
    host=os.environ["TIDB_HOST"],
    port=4000,
    user=os.environ["TIDB_USER"],
    password=os.environ["TIDB_PASS"],
    database="signflow",
    ssl_ca=certifi.where(),
    ssl_verify_cert=True,
    ssl_verify_identity=True,
    connect_timeout=10,
)
cur = c.cursor()
cur.execute("SHOW TABLES")
print(cur.fetchall())