import html
import json
import mimetypes
import os
import sys
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import agent

STATIC = Path(__file__).resolve().parent / "static"
RECORD = Path(__file__).resolve().parent / "docs/example-world.json"
CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"


class Public(BaseHTTPRequestHandler):
    server_version = ""
    sys_version = ""
    timeout = 30
    private = False

    def version_string(self):
        return ""

    def send_error(self, code, message=None, explain=None):
        if code == 501:
            return self.method_not_allowed()
        return self.json(code, {"error": "Invalid request."})

    def send(self, status, data=b"", content_type="application/json", cache="no-store"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def json(self, status, data):
        self.send(
            status,
            json.dumps(data).encode(),
            cache=("no-store" if self.private else "max-age=30")
            if status == 200 and self.path == "/state.json"
            else "no-store",
        )

    def denied(self):
        return False

    def do_GET(self):
        try:
            if self.denied():
                return self.json(403, {"error": "Forbidden."})
            path = urlsplit(self.path).path
            if path == "/state.json":
                return self.json(200, agent.state(self.private))
            if path == "/world.json" and not self.private:
                return self.send(200, RECORD.read_bytes(), cache="no-cache")
            if path == "/":
                name = "desk.html" if self.private else "worlds.html"
            elif path == "/morning" and not self.private:
                name = "public.html"
            elif path.startswith("/static/"):
                name = path[len("/static/") :]
                if (
                    not name
                    or "/" in name
                    or "\\" in name
                    or name in (".", "..")
                    or "%" in name
                    or (not self.private and name == "desk.html")
                ):
                    return self.json(404, {"error": "Not found."})
            else:
                return self.json(404, {"error": "Not found."})
            file = {f.name: f for f in STATIC.iterdir()}.get(name)  # the path never comes from the request
            if not file or not file.is_file() or file.resolve().parent != STATIC.resolve():
                return self.json(404, {"error": "Not found."})
            content_type = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
            data = file.read_bytes()
            if name == "worlds.html":
                repo = html.escape(agent.config()["code_repo"])
                data = data.replace(b"{{code_repo}}", repo.encode())
            self.send(200, data, content_type, "no-cache" if name.endswith(".html") else "max-age=3600")
        except Exception:  # noqa: BLE001 - last resort: log it and answer 500
            traceback.print_exc(file=sys.stderr)
            self.json(500, {"error": "Something went wrong."})

    do_HEAD = do_GET

    def method_not_allowed(self):
        if self.denied():
            return self.json(403, {"error": "Forbidden."})
        self.json(405, {"error": "Method not allowed."})

    do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = method_not_allowed


class Desk(Public):
    private = True

    def denied(self):
        return self.headers.get("x-sprite-public-internet", "").lower() == "true"

    def do_POST(self):
        try:
            if self.denied():
                return self.json(403, {"error": "Forbidden."})
            origin = self.headers.get("Origin", "")
            parsed = urlsplit(origin)
            if (
                parsed.scheme not in ("http", "https")
                or not parsed.netloc
                or parsed.netloc.lower() != self.headers.get("Host", "").lower()
                or parsed.path
                or parsed.query
                or parsed.fragment
            ):
                return self.json(403, {"error": "Forbidden."})
            if self.headers.get_content_type() != "application/json":
                return self.json(403, {"error": "Forbidden."})
            try:
                size = int(self.headers.get("Content-Length", ""))
                if size < 0 or size > 20000:
                    raise ValueError()
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError()  # noqa: TRY004 - caught just below, answers 400
            except (ValueError, UnicodeError):
                return self.json(400, {"error": "Invalid request."})
            if self.path == "/look":
                if data:
                    return self.json(400, {"error": "Invalid request."})
                look_id = agent.start_look()

                def run():
                    try:
                        agent.run_look(look_id)
                    except Exception:  # noqa: BLE001 - background thread: run_look already saved the error
                        traceback.print_exc(file=sys.stderr)

                threading.Thread(target=run, daemon=True).start()
                return self.json(202, agent.state(True))
            if self.path == "/decide":
                if set(data) != {"id", "choice", "issue_title", "issue_body", "comment"}:
                    return self.json(400, {"error": "Invalid request."})
                agent.decide(**data)
                return self.json(200, agent.state(True))
            return self.json(404, {"error": "Not found."})
        except (agent.Busy, agent.Waiting, agent.AlreadyDecided) as exc:
            self.json(409, {"error": str(exc)})
        except agent.DecisionError as exc:
            self.json(400, {"error": str(exc)})
        except agent.SendError as exc:
            self.json(502, {"error": str(exc)})
        except (ValueError, TypeError):
            self.json(400, {"error": "Invalid request."})
        except Exception:  # noqa: BLE001 - last resort: log it and answer 500
            traceback.print_exc(file=sys.stderr)
            self.json(500, {"error": "Something went wrong."})


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in ("public", "desk"):
        sys.exit("Usage: python3 web.py public|desk")
    agent.init()
    if sys.argv[1] == "desk":
        agent.recover()
    ThreadingHTTPServer(
        ("0.0.0.0", int(os.environ.get("PORT", "3000" if sys.argv[1] == "desk" else "8080"))),
        Desk if sys.argv[1] == "desk" else Public,
    ).serve_forever()
