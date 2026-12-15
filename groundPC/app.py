#!/usr/bin/env python3
"""Portable localhost ground station. Python standard library only."""
import argparse
import hmac
import ipaddress
import json
from pathlib import Path
import secrets
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler
import webbrowser

ROOT=Path(__file__).resolve().parent


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None


class Connection:
    def __init__(self):
        self.lock=threading.Lock();self.url='';self.token=''
        self.opener=build_opener(NoRedirect(),ProxyHandler({}))
    @staticmethod
    def validate(url,token):
        if not isinstance(url,str) or not isinstance(token,str) or len(token)<24 or len(token)>256:
            raise ValueError('Enter the Pi URL and its pairing token (at least 24 characters)')
        parsed=urlsplit(url)
        if parsed.scheme!='http' or not parsed.hostname or parsed.username or parsed.password or parsed.path not in ('','/') or parsed.query or parsed.fragment:
            raise ValueError('Use http://PI-IP:8765 with no path or credentials')
        port=parsed.port or 80
        if not 1<=port<=65535:raise ValueError('Invalid port')
        addresses=socket.getaddrinfo(parsed.hostname,port,type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(a[4][0]).is_private for a in addresses):
            raise ValueError('Use the Pi private hotspot/LAN IP address')
        # Pin the resolved private address for this connection (no DNS rebinding).
        address=addresses[0][4][0]
        host=f'[{address}]' if ':' in address else address
        return f'http://{host}:{port}',token
    def call(self,path,body=None,connection=None):
        with self.lock:url,token=connection or (self.url,self.token)
        if not url:raise ValueError('Connect to the Pi first')
        data=json.dumps(body,allow_nan=False).encode() if body is not None else None
        req=Request(url+path,data=data,headers={'Authorization':f'Bearer {token}','Content-Type':'application/json'})
        try:
            with self.opener.open(req,timeout=65 if path=='/api/command' else 2) as response:
                payload=response.read(2_000_001)
                if len(payload)>2_000_000:raise ValueError('Pi response too large')
                return response.status,response.headers.get_content_type(),payload
        except HTTPError as exc:
            return exc.code,'application/json',exc.read(65536)
        except (URLError, OSError) as exc:
            reason=exc.reason if isinstance(exc,URLError) else exc
            if isinstance(reason,TimeoutError):
                detail='Connection timed out'
            elif isinstance(reason,ConnectionRefusedError):
                detail='Connection refused'
            else:
                detail='Network connection failed'
            raise ConnectionError(f'{detail} contacting Pi at {url}. Check the Pi IP, '
                                  'flight_service.py, port 8765, and that both devices can communicate on the same Wi-Fi.') from exc
    def connect(self,url,token):
        pair=self.validate(url,token)
        status,mime,payload=self.call('/api/status',connection=pair)
        if status!=200:raise ValueError('Pi rejected connection; check IP, token, and service')
        json.loads(payload)
        with self.lock:self.url,self.token=pair


class Server(ThreadingHTTPServer):
    daemon_threads=True
    allow_reuse_address=True


def handler_for(connection,nonce):
    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup();self.connection.settimeout(10)
        def log_message(self,*args):pass
        def reply(self,status,data,mime='application/json'):
            if not isinstance(data,bytes):data=json.dumps(data,allow_nan=False).encode()
            try:
                self.send_response(status);self.send_header('Content-Type',mime)
                self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','no-store')
                self.send_header('X-Content-Type-Options','nosniff')
                self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'")
                self.end_headers()
                self.wfile.write(data)
            except (ConnectionError,TimeoutError):pass
        def local_request(self,post=False):
            port=self.server.server_address[1]
            allowed={f'127.0.0.1:{port}',f'localhost:{port}'}
            if self.headers.get('Host') not in allowed:
                self.reply(403,dict(error='Open this app on localhost'));return False
            origin=self.headers.get('Origin')
            if origin and origin not in {f'http://{h}' for h in allowed}:
                self.reply(403,dict(error='Cross-origin request rejected'));return False
            if post and not hmac.compare_digest(self.headers.get('X-Local-Token',''),nonce):
                self.reply(403,dict(error='Reload the ground station page'));return False
            return True
        def do_GET(self):
            if not self.local_request():return
            static={'/':('index.html','text/html'),'/app.js':('app.js','text/javascript'),'/style.css':('style.css','text/css')}
            if self.path in static:
                filename,mime=static[self.path];self.reply(200,(ROOT/'static'/filename).read_bytes(),mime)
            elif self.path=='/api/session':
                with connection.lock:url=connection.url
                self.reply(200,dict(csrf=nonce,pi_url=url))
            elif self.path in ('/api/status','/api/frame'):
                try:
                    code,mime,data=connection.call(self.path);self.reply(code,data,mime)
                except Exception as exc:self.reply(503,dict(error=str(exc)))
            else:self.reply(404,dict(error='Not found'))
        def do_POST(self):
            if not self.local_request(post=True):return
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=65536:raise ValueError('Invalid request size')
                body=json.loads(self.rfile.read(size))
                if self.path=='/api/connect':
                    connection.connect(body.get('url'),body.get('token'));self.reply(200,dict(ok=True))
                elif self.path in ('/api/command','/api/lease'):
                    code,mime,data=connection.call(self.path,body);self.reply(code,data,mime)
                else:self.reply(404,dict(error='Not found'))
            except (ValueError,TypeError) as exc:self.reply(400,dict(error=str(exc)))
            except Exception as exc:self.reply(503,dict(error=str(exc)))
    return Handler


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port',type=int,default=8080)
    parser.add_argument('--no-browser',action='store_true')
    parser.add_argument('--config',type=Path,default=ROOT/'config.json')
    args=parser.parse_args()
    connection=Connection()
    if args.config.exists():
        config=json.loads(args.config.read_text())
        connection.url,connection.token=connection.validate(config['pi_url'],config['token'])
    server=Server(('127.0.0.1',args.port),handler_for(connection,secrets.token_urlsafe(32)))
    url=f'http://127.0.0.1:{server.server_address[1]}'
    print(f'Ground station: {url}\nKeep this terminal open. Ctrl+C stops the server.',flush=True)
    if not args.no_browser:webbrowser.open(url)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()


if __name__=='__main__':main()
