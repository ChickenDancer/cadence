#!/usr/bin/env python3
"""
Local dev server for Life Dashboard.

    python3 serve.py            # http://localhost:8000
    python3 serve.py 8080       # pick a port
    python3 serve.py --no-open  # don't launch a browser

Serves this folder over http so the app can fetch starter-data.json and
sample-data.json, which a file:// page is not allowed to do.

Responses carry no-cache headers, so a reload always picks up your latest
edit instead of a stale copy of the CSS or JS.

Nothing here is needed to deploy — GitHub Pages serves the same files.
"""

import functools
import http.server
import os
import socket
import socketserver
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PORT = 8000
PORTS_TO_TRY = 20


class Handler(http.server.SimpleHTTPRequestHandler):
    """Static file handler that refuses to let the browser cache anything."""

    extensions_map = dict(
        http.server.SimpleHTTPRequestHandler.extensions_map,
        **{
            ".js": "text/javascript",
            ".json": "application/json",
            ".css": "text/css",
            ".svg": "image/svg+xml",
        }
    )

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, fmt, *args):
        # One tidy line per request; skip the noisy default format.
        sys.stdout.write("  %s %s\n" % (self.command, self.path))
        sys.stdout.flush()


def find_port(preferred):
    """Return the first free port at or after `preferred`."""
    for port in range(preferred, preferred + PORTS_TO_TRY):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                probe.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return None


def main():
    args = [a for a in sys.argv[1:] if a != "--no-open"]
    open_browser = "--no-open" not in sys.argv

    try:
        preferred = int(args[0]) if args else DEFAULT_PORT
    except ValueError:
        sys.exit("Port must be a number, e.g. python3 serve.py 8080")

    port = find_port(preferred)
    if port is None:
        sys.exit(
            "No free port between %d and %d. Close whatever is using them, "
            "or pass a different port." % (preferred, preferred + PORTS_TO_TRY - 1)
        )
    if port != preferred:
        print("Port %d was busy, using %d instead." % (preferred, port))

    if not os.path.exists(os.path.join(ROOT, "index.html")):
        sys.exit("No index.html next to serve.py — run this from the project folder.")

    url = "http://localhost:%d/" % port
    handler = functools.partial(Handler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True

    with socketserver.TCPServer(("127.0.0.1", port), handler) as httpd:
        print("\n  Life Dashboard is running at  %s" % url)
        print("  Serving %s" % ROOT)
        print("  Press Ctrl+C to stop.\n")

        if open_browser:
            threading.Timer(0.5, webbrowser.open, args=[url]).start()

        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n  Stopped.\n")


if __name__ == "__main__":
    main()
