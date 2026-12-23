"""Drop root even on hosts that ignore the image's USER instruction."""

import os
import pwd

if os.geteuid() == 0:
    account = pwd.getpwnam("ai")
    os.setgroups([])
    os.setgid(account.pw_gid)
    os.setuid(account.pw_uid)

os.environ["HOME"] = "/home/ai"
os.execvp(
    "uvicorn",
    [
        "uvicorn",
        "app.main:app",
        "--no-access-log",
        "--host",
        "0.0.0.0",
        "--port",
        os.getenv("PORT", "8080"),
    ],
)
