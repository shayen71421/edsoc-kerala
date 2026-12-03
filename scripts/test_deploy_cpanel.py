import importlib.util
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
    def test_transient_reads_retry_and_credentials_never_enter_argv(self):
        replies = [subprocess.CompletedProcess([], 28, b''), subprocess.CompletedProcess([], 0, json.dumps({'status': 1, 'data': {}}).encode())]
        with patch.object(deploy.subprocess, 'run', side_effect=replies) as run, patch.object(deploy.time, 'sleep') as sleep:
            deploy.CPanel().call('Variables', 'get_user_information', read=True)
        self.assertEqual(run.call_count, 2)
        sleep.assert_called_once_with(1)
        args, kwargs = run.call_args
        self.assertNotIn('test-secret', ' '.join(args[0]))
        self.assertNotIn('--insecure', args[0])
        self.assertIn('60', args[0])
        self.assertIn(b'test-secret', kwargs['input'])
        self.assertNotIn('CPANEL_API_TOKEN', kwargs['env'])

    @patch.dict(os.environ, {'CPANEL_HOST': 'http://example.invalid', 'CPANEL_USERNAME': 'edsockcieeekeral', 'CPANEL_API_TOKEN': 'test-secret'})
    def test_plain_http_rejected(self):
        with self.assertRaises(deploy.DeploymentError):
            deploy.CPanel()


if __name__ == '__main__':
    unittest.main()
