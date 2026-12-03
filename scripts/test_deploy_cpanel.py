import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('deploy', Path(__file__).with_name('deploy-cpanel.py'))
deploy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deploy)


def api2(rows):
    return {'cpanelresult': {'event': {'result': 1}, 'data': rows}}


class Responses(unittest.TestCase):
    @patch.dict(os.environ, {'CPANEL_API_TOKEN': 'test-secret'})
    def test_health_diagnostics_are_visible_without_cpanel_credentials(self):
        with patch.object(deploy.subprocess, 'run', return_value=subprocess.CompletedProcess([], 1)) as run:
            with self.assertRaisesRegex(deploy.DeploymentError, 'Public health verification failed'):
                deploy.verify_health('/kerala-edsoc')
        kwargs = run.call_args.kwargs
        self.assertNotIn('CPANEL_API_TOKEN', kwargs['env'])
        self.assertIsNone(kwargs.get('stderr'))

    def test_maintenance_check_uses_longer_timeouts_without_following_redirects(self):
        with patch.object(deploy.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, b'503')) as run:
            self.assertEqual(deploy.http_status('https://example.invalid/'), '503')
        command = run.call_args.args[0]
        self.assertEqual(command[command.index('--connect-timeout') + 1], '120')
        self.assertEqual(command[command.index('--max-time') + 1], '300')
        self.assertNotIn('--location', command)
        self.assertNotIn('--insecure', command)

    def test_http_success_does_not_hide_failed_extraction(self):
        for row in [{'result': 0}, {'result': 1, 'err': 'secret error'},
                    {'result': 1, 'output': 'cannot create output file'},
                    {'result': 1, 'output': 'bad CRC'}, {}]:
            with self.assertRaises(deploy.DeploymentError) as error:
                deploy.api_result(api2([row]), True, 'fileop')
            self.assertNotIn('secret', str(error.exception))
        self.assertEqual(len(deploy.api_result(api2([{'result': 1, 'output': 'inflating: app.js'}]), True, 'fileop')), 1)
        self.assertEqual(len(deploy.api_result(api2([{'result': 1, 'output': 'inflating: node_modules/next/error.js'}]), True, 'fileop')), 1)

    def test_every_file_result_checked(self):
        with self.assertRaises(deploy.DeploymentError):
            deploy.api_result(api2([{'result': 1}, {'result': 0}]), True, 'fileop')

    def test_upload_checks_per_file_status(self):
        response = {'status': 1, 'errors': None, 'data': {'failed': 0, 'succeeded': 1, 'uploads': [{'status': 0}]}}
        with self.assertRaises(deploy.DeploymentError):
            deploy.api_result(response, operation='upload_files')

    def test_failed_extraction_never_activates(self):
        class Fake(deploy.CPanel):
            def __init__(self):
                self.operations = []
            def listing(self, directory):
                return {}
            def call(self, module, operation, params, **kwargs):
                self.operations.append(operation)
                return deploy.api_result(api2([{'result': 0}]), True, 'fileop')
        api = Fake()
        release = 'r-' + 'a' * 40 + '-1-1'
        with self.assertRaises(deploy.DeploymentError):
            api.extract(deploy.ROOT + '/' + release, release)
        self.assertEqual(api.operations, ['fileop'])

    def test_uncertain_extraction_reconciles_without_retry(self):
        class Fake(deploy.CPanel):
            def __init__(self):
                self.reads = self.writes = 0
            def listing(self, directory):
                self.reads += 1
                return {}
            def call(self, *args, **kwargs):
                self.writes += 1
                raise deploy.Uncertain('transport failed')
        api = Fake()
        release = 'r-' + 'a' * 40 + '-1-1'
        with self.assertRaisesRegex(deploy.DeploymentError, 'no activation'):
            api.extract(deploy.ROOT + '/' + release, release)
        self.assertEqual((api.reads, api.writes), (2, 1))

    @patch.dict(os.environ, {'CPANEL_HOST': 'https://example.invalid:2083', 'CPANEL_USERNAME': 'edsockcieeekeral', 'CPANEL_API_TOKEN': 'test-secret'})
    def test_session_retries_only_reads_and_keeps_tls_and_timeouts(self):
        api = deploy.CPanel()
        self.addCleanup(api.close)
        response = unittest.mock.MagicMock()
        response.__enter__.return_value = response
        response.status_code = 200
        response.json.return_value = {'status': 1, 'data': {}}
        with patch.object(api.session, 'request', side_effect=[deploy.requests.ConnectTimeout('test-secret'), response]) as request, \
             patch.object(deploy.time, 'sleep') as sleep, patch.object(deploy.sys, 'stderr', io.StringIO()):
            self.assertEqual(api.call('Variables', 'get_user_information', read=True), {})
        self.assertEqual(request.call_count, 2)
        sleep.assert_called_once_with(1)
        kwargs = request.call_args.kwargs
        self.assertEqual(kwargs['timeout'], (120, 300))
        self.assertTrue(kwargs['verify'])
        self.assertFalse(kwargs['allow_redirects'])
        self.assertTrue(kwargs['stream'])
        self.assertEqual(api.session.headers['Authorization'], 'cpanel edsockcieeekeral:test-secret')
        self.assertFalse(api.session.trust_env)
        self.assertEqual(api.session.get_adapter(api.host).max_retries.total, 0)
        response.__exit__.assert_called_once()

    @patch.dict(os.environ, {'CPANEL_HOST': 'http://example.invalid', 'CPANEL_USERNAME': 'edsockcieeekeral', 'CPANEL_API_TOKEN': 'test-secret'})
    def test_plain_http_rejected(self):
        with self.assertRaises(deploy.DeploymentError):
            deploy.CPanel()

    @patch.dict(os.environ, {'CPANEL_HOST': 'https://example.invalid:2083', 'CPANEL_USERNAME': 'edsockcieeekeral', 'CPANEL_API_TOKEN': 'test-secret'})
    def test_transport_diagnostics_are_safe_and_reads_remain_bounded(self):
        errors = [(deploy.requests.ConnectTimeout, 'connection timeout'),
                  (deploy.requests.ReadTimeout, 'response timeout'),
                  (deploy.requests.exceptions.SSLError, 'TLS verification or handshake failed'),
                  (deploy.requests.ConnectionError, 'connection or response interrupted')]
        api = deploy.CPanel()
        self.addCleanup(api.close)
        for error_type, reason in errors:
            output = io.StringIO()
            with patch.object(api.session, 'request', side_effect=error_type('test-secret')) as request, \
                 patch.object(deploy.time, 'sleep') as sleep, patch.object(deploy.sys, 'stderr', output):
                with self.assertRaisesRegex(deploy.Uncertain, reason):
                    api.call('Variables', 'get_user_information', read=True)
            self.assertEqual(request.call_count, 4)
            self.assertEqual([call.args[0] for call in sleep.call_args_list], [1, 2, 4])
            self.assertIn('Variables/get_user_information: attempt 4/4', output.getvalue())
            for private in ['test-secret', 'example.invalid', 'edsockcieeekeral']:
                self.assertNotIn(private, output.getvalue())

    @patch.dict(os.environ, {'CPANEL_HOST': 'https://example.invalid:2083', 'CPANEL_USERNAME': 'edsockcieeekeral', 'CPANEL_API_TOKEN': 'test-secret'})
    def test_diagnostics_do_not_replay_mutations_and_close_invalid_responses(self):
        api = deploy.CPanel()
        self.addCleanup(api.close)
        response = unittest.mock.MagicMock()
        response.__enter__.return_value = response
        response.status_code = 200
        response.json.side_effect = ValueError('test-secret')
        for reply in [deploy.requests.ReadTimeout('test-secret'), response]:
            output = io.StringIO()
            with patch.object(api.session, 'request', side_effect=[reply]) as request, \
                 patch.object(deploy.time, 'sleep') as sleep, patch.object(deploy.sys, 'stderr', output):
                with self.assertRaises(deploy.Uncertain) as caught:
                    api.call('Fileman', 'save_file_content', {'content': 'test-secret'})
            self.assertEqual(request.call_count, 1)
            self.assertEqual(request.call_args.kwargs['timeout'], (120, 900))
            sleep.assert_not_called()
            self.assertIn('attempt 1/1', output.getvalue())
            self.assertNotIn('test-secret', output.getvalue() + str(caught.exception))
        response.__exit__.assert_called_once()

    def test_main_always_closes_session_on_failure(self):
        with patch.object(deploy, 'CPanel') as constructor, patch.object(deploy, 'prepare', side_effect=deploy.DeploymentError('stopped')), \
             patch.object(deploy.sys, 'argv', ['deploy-cpanel.py', 'prepare']):
            with self.assertRaises(deploy.DeploymentError):
                deploy.main()
        constructor.return_value.close.assert_called_once()

# The transport is replaced with cPanel-shaped responses backed by a temporary
# filesystem. Activation, journaling, backup and rollback run unmodified.
import shutil
import tempfile


class FilesystemPanel(deploy.CPanel):
    def __init__(self):
        self.operations = []
        self.fail_copy = None
        self.uncertain_rename = False

    def call(self, module, operation, params=None, **options):
        p = params or {}
        self.operations.append((operation, dict(p)))
        if operation == 'list_files':
            rows = []
            for file in Path(p['dir']).iterdir():
                stat = file.lstat()
                rows.append({'file': file.name, 'type': 'link' if file.is_symlink() else 'dir' if file.is_dir() else 'file',
                             'size': stat.st_size, 'mtime': stat.st_mtime_ns, 'mode': stat.st_mode})
            return rows
        if operation == 'get_file_content':
            return {'content': (Path(p['dir']) / p['file']).read_text()}
        if operation == 'save_file_content':
            (Path(p['dir']) / p['file']).write_text(p['content'])
            return {}
        if operation == 'mkdir':
            Path(p['path'], p['name']).mkdir(mode=int(p['permissions'], 8))
            return [{}]
        if operation == 'delete_file':
            target = Path(p['path'])
            shutil.rmtree(target) if target.is_dir() else target.unlink()
            return {}
        if operation == 'search':
            rows = []
            for file in Path(p['dir']).rglob('*'):
                stat = file.lstat()
                rows.append({'file': str(file), 'type': 'link' if file.is_symlink() else 'dir' if file.is_dir() else 'file',
                             'size': stat.st_size, 'mtime': stat.st_mtime_ns, 'mode': stat.st_mode})
            return rows
        if operation == 'fileop':
            source, destination = Path(p['sourcefiles']), Path(p['destfiles'])
            if p['op'] == 'copy':
                if str(source) == self.fail_copy:
                    raise deploy.DeploymentError('Mocked copy failure')
                shutil.copytree(source, destination) if source.is_dir() else shutil.copy2(source, destination)
            elif p['op'] == 'rename':
                source.rename(destination)
                if self.uncertain_rename:
                    self.uncertain_rename = False
                    raise deploy.Uncertain('Lost response after completed rename')
            else:
                raise AssertionError('Unexpected file operation')
            return deploy.api_result(api2([{'result': 1, 'src': str(source), 'dest': str(destination)}]), True, 'fileop')
        raise AssertionError('Unexpected API operation: ' + operation)


class Transaction(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='edsoc-api-test-')
        self.addCleanup(self.temporary.cleanup)
        home = self.temporary.name
        values = {'HOME': home, 'ROOT': home + '/.edsoc-deploy', 'APP': home + '/edsoc-next-stable',
                  'DATA': home + '/.edsoc-cms-data', 'CONFIG': home + '/.edsoc-preview.env',
                  'NODE': home + '/edsoc-node-runtime/bin/node', 'LOCK': home + '/.edsoc-deploy/active.lock'}
        for key, value in values.items():
            patcher = patch.object(deploy, key, value)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = patch.dict(os.environ, {'RUNNER_TEMP': home})
        patcher.start()
        self.addCleanup(patcher.stop)
        self.commit, self.old_commit = 'a' * 40, 'b' * 40
        release = 'r-' + self.commit + '-1-1'
        self.job = deploy.ROOT + '/' + release
        self.stage = self.job + '/' + release
        self.route = home + '/public_html/kerala-edsoc/.htaccess'
        for directory in [deploy.APP + '/.next', deploy.DATA + '/media', self.stage + '/.next', str(Path(self.route).parent)]:
            Path(directory).mkdir(parents=True)
        self.routing = 'PassengerAppRoot ' + deploy.APP + '\nPassengerBaseURI /kerala-edsoc\nPassengerNodejs ' + deploy.NODE + '\nPassengerStartupFile app.js\n'
        Path(self.route).write_text(self.routing)
        Path(deploy.CONFIG).write_text('EDSOC_DATA_DIR=' + deploy.DATA + '\nCMS_SESSION_SECRET=private-test-value\n')
        Path(deploy.CONFIG).chmod(0o600)
        Path(deploy.DATA, 'published.json').write_text('{"title":"before"}')
        Path(deploy.DATA, 'accounts.json').write_text('[{"email":"local@example.invalid"}]')
        Path(deploy.DATA, 'media', 'original.webp').write_bytes(b'original media')
        for directory, build, commit in [(deploy.APP, 'old', self.old_commit), (self.stage, 'new', self.commit)]:
            Path(directory, '.next', 'BUILD_ID').write_text(build)
            Path(directory, 'app.js').write_text(build + ' code')
            Path(directory, 'release.json').write_text(json.dumps({'commit': commit}))
        self.api = FilesystemPanel()
        self.state = {'method': 'file-api-v1', 'release': release, 'commit': self.commit, 'directory': self.job,
                      'backup': deploy.ROOT + '/backup-2026-12-03-' + release,
                      'mapping': deploy.inspect(self.api), 'phase': 'staged'}
        self.calls = []

    def healthy(self, base, commit=None):
        self.calls.append(commit)
        self.assertEqual(base, '/kerala-edsoc')
        if commit:
            self.assertEqual(json.loads(Path(deploy.APP, 'release.json').read_text())['commit'], commit)
        self.assertEqual(Path(self.route).read_text(), self.routing)

    def maintenance(self, url):
        self.assertIn('RewriteRule ^ - [R=503,L]', Path(self.route).read_text())
        return '503'

    def test_successful_deployment_keeps_one_backup_and_preserves_cms_and_environment(self):
        before = deploy.fingerprint(self.api, deploy.DATA)
        config = Path(deploy.CONFIG).read_text()
        deploy.activate(self.api, self.state, self.healthy, self.maintenance)
        self.assertEqual(self.state['phase'], 'complete')
        self.assertEqual(Path(deploy.APP, 'app.js').read_text(), 'new code')
        self.assertEqual(deploy.fingerprint(self.api, deploy.DATA), before)
        self.assertEqual(Path(deploy.CONFIG).read_text(), config)
        self.assertTrue(Path(self.state['backup'], 'verified.json').exists())
        self.assertTrue(Path(self.state['backup'], 'data', 'accounts.json').exists())
        self.assertEqual(Path(self.state['backup']).stat().st_mode & 0o777, 0o700)
        self.assertFalse(Path(self.job, 'previous').exists())
        self.assertFalse(Path(deploy.LOCK).exists())

    def test_failed_health_restores_app_and_routing_but_retains_new_records_and_uploads(self):
        def health(base, commit=None):
            if commit == self.commit:
                Path(deploy.DATA, 'published.json').write_text('{"title":"edited after backup"}')
                Path(deploy.DATA, 'media', 'new.webp').write_bytes(b'new upload')
                raise deploy.DeploymentError('Mocked health failure')
            self.healthy(base, commit)
        with self.assertRaisesRegex(deploy.DeploymentError, 'original application and routing restored'):
            deploy.activate(self.api, self.state, health, self.maintenance)
        self.assertEqual(Path(deploy.APP, 'app.js').read_text(), 'old code')
        self.assertEqual(Path(self.route).read_text(), self.routing)
        self.assertEqual(Path(deploy.DATA, 'published.json').read_text(), '{"title":"edited after backup"}')
        self.assertTrue(Path(deploy.DATA, 'media', 'new.webp').exists())
        self.assertEqual(Path(self.state['backup'], 'data', 'published.json').read_text(), '{"title":"before"}')
        self.assertFalse(Path(deploy.LOCK).exists())

    def test_failed_backup_restores_routing_without_activation(self):
        self.api.fail_copy = deploy.DATA
        with self.assertRaises(deploy.DeploymentError):
            deploy.activate(self.api, self.state, self.healthy, self.maintenance)
        self.assertEqual(Path(deploy.APP, 'app.js').read_text(), 'old code')
        self.assertEqual(Path(self.route).read_text(), self.routing)
        self.assertFalse(any(operation == 'fileop' and params.get('op') == 'rename' for operation, params in self.api.operations))

    def test_maintenance_must_be_enforced_before_snapshot(self):
        with self.assertRaises(deploy.DeploymentError):
            deploy.activate(self.api, self.state, self.healthy, lambda _: '200')
        self.assertEqual(Path(self.route).read_text(), self.routing)
        self.assertFalse(Path(self.state['backup'], 'data').exists())

    def test_uncertain_rename_is_reconciled_without_repeating_mutation(self):
        self.api.uncertain_rename = True
        deploy.activate(self.api, self.state, self.healthy, self.maintenance)
        moves = [params for operation, params in self.api.operations if operation == 'fileop' and params.get('op') == 'rename']
        self.assertEqual(len(moves), 2)
        self.assertEqual(self.state['phase'], 'complete')

    def test_snapshot_rejects_a_change_during_copy(self):
        original = self.api.fileop
        def copy(operation, source, destination):
            original(operation, source, destination)
            if operation == 'copy' and source == deploy.DATA:
                Path(deploy.DATA, 'published.json').write_text('{"title":"concurrent change"}')
        self.api.fileop = copy
        with self.assertRaises(deploy.DeploymentError):
            deploy.activate(self.api, self.state, self.healthy, self.maintenance)
        self.assertEqual(Path(deploy.APP, 'app.js').read_text(), 'old code')
        self.assertEqual(Path(self.route).read_text(), self.routing)
        self.assertIn('concurrent change', Path(deploy.DATA, 'published.json').read_text())

    def test_existing_interlock_is_never_stolen(self):
        Path(deploy.LOCK).mkdir()
        Path(deploy.LOCK, 'owner.json').write_text('{"release":"another-run"}')
        with self.assertRaises(deploy.DeploymentError):
            deploy.activate(self.api, self.state, self.healthy, self.maintenance)
        self.assertEqual(Path(deploy.LOCK, 'owner.json').read_text(), '{"release":"another-run"}')
        self.assertEqual(Path(self.route).read_text(), self.routing)

    def test_cms_lock_must_drain_before_copy(self):
        Path(deploy.DATA + '.lock').mkdir()
        with patch.object(deploy.time, 'sleep'), self.assertRaises(deploy.DeploymentError):
            deploy.activate(self.api, self.state, self.healthy, self.maintenance)
        self.assertFalse(Path(self.state['backup'], 'data').exists())
        self.assertTrue(Path(deploy.DATA + '.lock').exists())
        self.assertEqual(Path(self.route).read_text(), self.routing)

    def test_explicit_base_path_cannot_change_the_configured_public_url(self):
        with self.assertRaisesRegex(deploy.DeploymentError, 'conflicts'):
            deploy.inspect(self.api, '/education-society', 'public_html/kerala-edsoc/.htaccess')
        self.assertEqual(Path(self.route).read_text(), self.routing)

    def test_failed_rollback_keeps_interlock_for_manual_recovery(self):
        def health(base, commit=None):
            if commit == self.commit or Path(self.job, 'failed').exists():
                raise deploy.DeploymentError('Mocked unhealthy application')
            self.healthy(base, commit)
        with self.assertRaisesRegex(deploy.DeploymentError, 'automatic recovery could not finish'):
            deploy.activate(self.api, self.state, health, self.maintenance)
        self.assertTrue(Path(deploy.LOCK).exists())
        self.assertEqual(Path(deploy.APP, 'app.js').read_text(), 'old code')

    def test_cleanup_is_confined_to_verified_owned_backups(self):
        other = Path(deploy.ROOT, 'unrelated')
        other.mkdir()
        old = Path(deploy.ROOT, 'backup-2026-01-01-r-' + 'c' * 40 + '-1-1')
        old.mkdir()
        (old / 'verified.json').write_text('{"method":"file-api-v1"}')
        deploy.activate(self.api, self.state, self.healthy, self.maintenance)
        self.assertTrue(other.exists())
        self.assertFalse(old.exists())
        self.assertTrue(Path(self.state['backup']).exists())
        with self.assertRaises(deploy.DeploymentError):
            self.api.delete(deploy.DATA)
        with self.assertRaises(deploy.DeploymentError):
            self.api.delete(deploy.ROOT + '/../.edsoc-cms-data')


if __name__ == '__main__':
    unittest.main()
