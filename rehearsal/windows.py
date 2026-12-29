"""Windows operator entry point. No migration or arbitrary SQL mode."""
import argparse
from contextlib import closing
import os
import secrets
import sys

from rehearsal.guard import connect, secret, require, rows
from rehearsal.tunnel import forward


def serve():
    import uvicorn
    from backend import db_connection
    password = secret("api")

    def factory():
        return connect("api", password)

    with closing(factory()) as c:
        require(rows(c, """SELECT COUNT(*) FROM users WHERE is_active=1 AND status='APPROVED'
                         AND username IN ('response_maker','response_checker_a','response_checker_b')""")
                == [(3,)], "Fixtures required")
    # Install the guarded factory before any route imports a connection alias.
    require(not any(k.startswith("backend.") and k != "backend.db_connection"
                    for k in sys.modules), "Use a fresh process")
    db_connection.get_connection = factory
    os.environ["AUTH_SECRET_KEY"] = secrets.token_urlsafe(48)
    os.environ["SENTINEL_RESPONSE"] = "1"
    from backend.main import app
    from fastapi.responses import JSONResponse

    @app.middleware("http")
    async def simulation_only(request, call_next):
        path = request.url.path
        if request.method not in {"GET", "HEAD", "OPTIONS"} and not (
            request.method == "POST" and (path in {"/api/v1/auth/login", "/api/v1/auth/logout"}
                                          or path.startswith("/api/v1/containment/"))
        ):
            return JSONResponse({"detail": "Rehearsal scope only"}, status_code=403)
        return await call_next(request)

    uvicorn.run(app, host="127.0.0.1", port=18005, access_log=False)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["verify", "fixtures", "tests", "api"])
    args = parser.parse_args()
    require(sys.platform == "win32" and os.environ.get("FR_SCOPE") == args.mode,
            "Wrong platform or unapproved scope")
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    for key in list(os.environ):
        if key.startswith("BANKING_DB_"):
            del os.environ[key]
    from rehearsal.guard import PORT, TARGET
    require(os.environ.get("FR_PORT") == str(PORT) and os.environ.get("FR_DATABASE") == TARGET,
            "Wrong port or schema")
    with forward():
        if args.mode == "verify":
            with closing(connect("verify", secret("verify"))) as c:
                c.start_transaction(readonly=True)
                try:
                    print("005 runtime contract visible. Request count:",
                          rows(c, "SELECT COUNT(*) FROM Containment_Request")[0][0])
                finally:
                    c.rollback()
        elif args.mode == "fixtures":
            from backend.response_fixtures import main as fixtures
            fixtures(["--database", os.environ["FR_DATABASE"], "--confirm-disposable"])
        elif args.mode == "tests":
            from rehearsal.exercise import main as exercise
            exercise()
        else:
            serve()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        raise SystemExit(f"Stopped. Check scope, tunnel and clone before retry. {type(exc).__name__}") from None
