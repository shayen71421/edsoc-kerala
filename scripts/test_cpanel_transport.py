"""Real TLS/HTTP transport tests against an isolated local cPanel-shaped server."""
from contextlib import redirect_stderr
from email.parser import BytesParser
from email.policy import default
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import io
import json
import os
from pathlib import Path
import signal
import socket
import ssl
import subprocess
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

spec = importlib.util.spec_from_file_location('deploy_transport', Path(__file__).with_name('deploy-cpanel.py'))
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def get_request(self):
        connection = super().get_request()
        self.connections += 1
        return connection

    def shutdown_request(self, request):
        super().shutdown_request(request)
        self.closed.set()

    def handle_error(self, *_):
        pass  # Expected disconnects and rejected test certificates must not log payloads.


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *_):
        pass

    def do_GET(self):
        self.handle_api()

    def do_POST(self):
        self.handle_api()

    def handle_api(self):
        route = urlsplit(self.path)
        operation = route.path.rsplit('/', 1)[-1]
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        if route.path == '/json-api/cpanel':
            operation = parse_qs(body.decode() if self.command == 'POST' else route.query)['cpanel_jsonapi_func'][0]
        self.server.calls.append((self.command, operation, body))
        response = {'status': 1, 'data': {'ok': True}}
        if operation == 'list_files':
            response['data'] = []
        elif operation == 'get_file_content':
            response['data'] = {'content': self.server.saved}
        elif operation == 'save_file_content':
            self.server.saved = parse_qs(body.decode())['content'][0]
        elif operation == 'upload_files':
            message = BytesParser(policy=default).parsebytes(
                b'Content-Type: ' + self.headers['Content-Type'].encode() + b'\r\n\r\n' + body)
            self.server.upload = {part.get_param('name', header='content-disposition'):
                                  (part.get_filename(), part.get_payload(decode=True)) for part in message.iter_parts()}
            response['data'] = {'failed': 0, 'succeeded': 1, 'uploads': [{'status': 1}]}
        elif operation == 'fileop':
            response = {'cpanelresult': {'event': {'result': 1}, 'data': [{'result': 1}]}}
        elif operation == 'invalid':
            response = None
        if operation in ('drop', 'save_file_content') and operation not in self.server.dropped:
            self.server.dropped.add(operation)
            self.close_connection = True
            self.connection.shutdown(socket.SHUT_RDWR)
            return
        payload = b'private-response' if response is None else json.dumps(response).encode()
        self.send_response(302 if operation == 'redirect' else 503 if operation == 'unavailable' else 200)
        if operation == 'redirect':
            self.send_header('Location', 'https://untrusted.invalid/secret')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(payload)))
        if operation == 'close':
            self.send_header('Connection', 'close')
        self.end_headers()
        if operation == 'slow':
            time.sleep(0.3)
        self.wfile.write(payload)
        self.wfile.flush()
        if operation in ('idle', 'close'):
            self.close_connection = True


class HTTPSConnectionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temporary = tempfile.TemporaryDirectory(prefix='edsoc-tls-test-')
        directory = Path(cls.temporary.name)
        cls.certificate = directory / 'certificate.pem'
        key = directory / 'key.pem'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                        '-keyout', str(key), '-out', str(cls.certificate), '-subj', '/CN=localhost',
                        '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cls.certificate, key)
        cls.server = Server(('127.0.0.1', 0), Handler)
        cls.server.socket = context.wrap_socket(cls.server.socket, server_side=True)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.temporary.cleanup()

    def setUp(self):
        self.server.connections = 0
        self.server.calls = []
        self.server.closed = threading.Event()
        self.server.dropped = set()
        self.server.saved = ''
        self.server.upload = None
        with patch.dict(os.environ, {'CPANEL_HOST': f'https://127.0.0.1:{self.server.server_port}',
                                     'CPANEL_USERNAME': 'edsockcieeekeral', 'CPANEL_API_TOKEN': 'local-test-token'}):
            self.api = deploy.CPanel()
        # Trust this fixture's CA, without disabling certificate/hostname verification.
        self.api.session.verify = str(self.certificate)
        self.addCleanup(self.api.close)

    def test_three_reads_reuse_one_tls_connection(self):
        for _ in range(3):
            self.assertEqual(self.api.call('Variables', 'get_user_information', read=True), {'ok': True})
        self.assertEqual(len(self.server.calls), 3)
        self.assertEqual(self.server.connections, 1)

    def test_reconnects_after_server_closes_idle_connection(self):
        self.api.call('Test', 'idle', read=True)
        self.assertTrue(self.server.closed.wait(2))
        self.api.call('Variables', 'get_user_information', read=True)
        self.assertEqual(self.server.connections, 2)
        self.assertEqual(len(self.server.calls), 2)

    def test_server_connection_close_header_reconnects(self):
        self.api.call('Test', 'close', read=True)
        self.api.call('Variables', 'get_user_information', read=True)
        self.assertEqual(self.server.connections, 2)

    def test_lost_read_response_retries_but_lost_write_response_does_not(self):
        with patch.object(deploy.time, 'sleep'), redirect_stderr(io.StringIO()):
            self.api.call('Test', 'drop', read=True)
        self.assertEqual(len(self.server.calls), 2)
        self.server.dropped.clear()
        with redirect_stderr(io.StringIO()), self.assertRaises(deploy.Uncertain):
            self.api.call('Test', 'drop')
        self.assertEqual(len(self.server.calls), 3)

    def test_uncertain_write_is_reconciled_by_reading_without_reposting(self):
        target = deploy.ROOT + '/r-' + 'a' * 40 + '-1-1/state.json'
        with redirect_stderr(io.StringIO()):
            self.api.write(target, 'private-test-content')
        self.assertEqual(self.server.saved, 'private-test-content')
        self.assertEqual([call[1] for call in self.server.calls],
                         ['save_file_content', 'get_file_content', 'get_file_content'])

    def test_multipart_upload_and_api2_use_the_same_connection(self):
        archive = Path(self.temporary.name) / 'release.zip'
        archive.write_bytes(b'PK-test-release')
        self.api.upload(archive, deploy.ROOT, 'release.zip')
        self.assertEqual(self.server.upload['file-1'], ('release.zip', b'PK-test-release'))
        self.assertEqual(self.server.upload['overwrite'][1], b'0')
        self.assertEqual(self.server.upload['dir'][1], deploy.ROOT.encode())
        self.api.call('Fileman', 'fileop', {'op': 'extract'}, api2=True)
        parameters = parse_qs(self.server.calls[-1][2].decode())
        self.assertEqual(parameters['cpanel_jsonapi_func'], ['fileop'])
        self.assertEqual(self.server.connections, 1)

    def test_invalid_json_and_http_errors_release_connection_without_leaking_body(self):
        for operation, reason in [('invalid', 'invalid JSON'), ('unavailable', 'HTTP 503'), ('redirect', 'redirect refused')]:
            output = io.StringIO()
            with redirect_stderr(output), self.assertRaisesRegex(deploy.Uncertain, reason):
                self.api.call('Test', operation)
            self.assertNotIn('private-response', output.getvalue())
            self.assertNotIn('local-test-token', output.getvalue())
        self.api.call('Variables', 'get_user_information', read=True)
        self.assertEqual(len(self.server.calls), 4)
        self.assertEqual(self.server.connections, 1)

    def test_untrusted_certificate_is_rejected(self):
        self.api.session.verify = True
        with redirect_stderr(io.StringIO()), self.assertRaisesRegex(deploy.Uncertain, 'TLS'):
            self.api.call('Test', 'get')
        self.assertEqual(len(self.server.calls), 0)

    def test_total_deadline_closes_slow_response_without_replaying_mutation(self):
        previous = signal.getsignal(signal.SIGALRM)
        started = time.monotonic()
        with patch.object(deploy, 'MUTATION_TIMEOUT', 0.1), redirect_stderr(io.StringIO()), \
             self.assertRaisesRegex(deploy.Uncertain, 'deadline exceeded'):
            self.api.call('Test', 'slow')
        self.assertLess(time.monotonic() - started, 2)
        self.assertEqual(len(self.server.calls), 1)
        self.assertEqual(signal.getitimer(signal.ITIMER_REAL), (0.0, 0.0))
        self.assertEqual(signal.getsignal(signal.SIGALRM), previous)
        self.api.call('Variables', 'get_user_information', read=True)


if __name__ == '__main__':
    unittest.main()
