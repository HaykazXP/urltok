#!/usr/bin/env python3
import json
import os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler


ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Basic CORS and no-cache for simplicity
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def do_POST(self):
        if self.path == '/api/delete':
            self.handle_delete()
            return
        self.send_response(404)
        self.end_headers()

    def handle_delete(self):
        try:
            length = int(self.headers.get('Content-Length') or '0')
            raw = self.rfile.read(length).decode('utf-8') if length else ''
            payload = json.loads(raw or '{}')
            index = int(payload.get('index'))
        except Exception:
            self.send_response(400)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"ok":false,"error":"invalid request body"}')
            return

        videos_path = os.path.join(ROOT, 'videos.txt')
        try:
            if not os.path.exists(videos_path):
                raise FileNotFoundError('videos.txt not found')
            with open(videos_path, 'r', encoding='utf-8') as f:
                lines = f.read().splitlines()
            if index < 0 or index >= len(lines):
                raise IndexError('index out of range')
            del lines[index]
            with open(videos_path, 'w', encoding='utf-8') as f:
                if lines:
                    f.write('\n'.join(lines) + '\n')
                else:
                    f.write('')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"ok": True, "remaining": len(lines)}).encode('utf-8'))
        except Exception as e:
            self.send_response(500)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"ok": False, "error": str(e)}).encode('utf-8'))


def main():
    os.chdir(ROOT)
    host = '127.0.0.1'
    port = int(os.environ.get('PORT', '8001'))
    with ThreadingHTTPServer((host, port), Handler) as httpd:
        print(f"Serving on http://{host}:{port}")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()


