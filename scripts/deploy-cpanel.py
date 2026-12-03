#!/usr/bin/env python3
"""cPanel transport for the private, host-side deployment transaction.

Only reads are retried. An uncertain mutation is reconciled, never replayed.
The worker owns activation/rollback and survives a lost runner connection.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlencode, urlsplit
import zipfile

HOME = '/home2/edsockcieeekeral'
ROOT = HOME + '/.edsoc-deploy'
NODE = HOME + '/edsoc-node-runtime/bin/node'
RELEASE = re.compile(r'r-[a-f0-9]{40}-[0-9]+-[0-9]+\Z')


class DeploymentError(Exception):
    """Only fixed, non-secret messages may be printed."""


class Uncertain(DeploymentError):
    pass


def require(condition, message):
    if not condition:
        raise DeploymentError(message)


def api_result(response, api2=False, operation=''):
    if api2:
        result = response.get('cpanelresult', {})
        require(result.get('event', {}).get('result') in (1, '1') and not result.get('error'), 'cPanel API operation failed')
        data = result.get('data')
        require(isinstance(data, list), 'Invalid cPanel API response')
        if operation in ('fileop', 'add_line', 'remove_line'):
            require(bool(data), 'cPanel returned no operation results')
        for row in data:
            require(not row.get('err') and not row.get('error'), 'cPanel per-file operation failed')
            if operation == 'mkdir':
                require(not row.get('reason'), 'cPanel directory creation failed')
            for key in ('status', 'result'):
                if key in row:
                    require(row[key] in (1, '1'), 'cPanel per-file operation failed')
            if operation == 'fileop':
                require(row.get('result') in (1, '1'), 'cPanel file result missing')
                output = '\n'.join(line for line in str(row.get('output', '')).splitlines()
                                   if not re.match(r'^\s*(Archive:|creating:|inflating:|extracting:|linking:)', line))
                require(not re.search(r'\b(error|failed|failure|cannot|unable|denied|bad crc|unexpected end)\b', output, re.I), 'cPanel extraction reported an error')
        return data
    require(response.get('status') in (1, '1') and not response.get('errors'), 'cPanel UAPI operation failed')
    data = response.get('data')
    if operation == 'upload_files':
        require(isinstance(data, dict) and data.get('failed') in (0, '0') and data.get('succeeded') in (1, '1'), 'cPanel upload failed')
        uploads = data.get('uploads', [])
        require(len(uploads) == 1 and uploads[0].get('status') in (1, '1'), 'cPanel per-file upload failed')
    return data


class CPanel:
    def __init__(self):
        self.host = os.environ.get('CPANEL_HOST', '').rstrip('/')
        self.username = os.environ.get('CPANEL_USERNAME', '')
        self.token = os.environ.get('CPANEL_API_TOKEN', '')
        url = urlsplit(self.host)
        require(url.scheme == 'https' and url.hostname and not url.username and not url.password
                and not url.path and not url.query and not url.fragment, 'CPANEL_HOST must be an HTTPS origin')
        require(self.username == 'edsockcieeekeral', 'Unexpected cPanel account')
        require(bool(re.fullmatch(r'[A-Za-z0-9_-]+', self.token)), 'CPANEL_API_TOKEN is missing or invalid')

    def call(self, module, operation, params=None, *, api2=False, read=False, upload=None):
        params = dict(params or {})
        endpoint = '/execute/' + module + '/' + operation
        if api2:
            endpoint = '/json-api/cpanel'
            params.update(cpanel_jsonapi_user=self.username, cpanel_jsonapi_apiversion=2,
                          cpanel_jsonapi_module=module, cpanel_jsonapi_func=operation)
        command = ['curl', '--silent', '--fail', '--proto', '=https', '--connect-timeout', '60',
                   '--max-time', '180' if read else '900', '--config', '-']
        if upload:
            command += ['--form-string', 'dir=' + params['dir'], '--form-string', 'overwrite=0',
                        '--form', 'file-1=@' + str(upload) + ';filename=' + params['filename']]
        else:
            command += ['--request', 'GET' if read else 'POST']
            if read:
                endpoint += '?' + urlencode(params)
            else:
                command += ['--data', urlencode(params)]
        command += [self.host + endpoint]
        # Authorization travels on stdin, never argv, logs, source or artifacts.
        config = 'header = ' + json.dumps('Authorization: cpanel ' + self.username + ':' + self.token) + '\n'
        environment = {k: v for k, v in os.environ.items() if not k.startswith('CPANEL_')}
        for attempt in range(4 if read else 1):
            try:
                response = subprocess.run(command, input=config.encode(), stdout=subprocess.PIPE,
                                          stderr=subprocess.DEVNULL, env=environment, timeout=910)
                if response.returncode:
                    raise Uncertain('cPanel transport failed; server state may have changed')
                parsed = json.loads(response.stdout)
            except (subprocess.TimeoutExpired, ValueError):
                failure = Uncertain('cPanel response was uncertain; inspect server state')
            except Uncertain as error:
                failure = error
            else:
                return api_result(parsed, api2, operation)
            if not read or attempt == 3:
                raise failure from None
            time.sleep(2 ** attempt)

    def listing(self, directory):
        data = self.call('Fileman', 'list_files', {'dir': directory, 'show_hidden': 1}, read=True)
        require(isinstance(data, list), 'Invalid directory listing')
        return {row['file']: row for row in data}

    def content(self, directory, name):
        data = self.call('Fileman', 'get_file_content', {'dir': directory, 'file': name}, read=True)
        require(isinstance(data, dict) and isinstance(data.get('content'), str), 'Invalid file response')
        return data['content']

    def mkdir(self, parent, name):
        require(parent == HOME or parent == ROOT, 'Invalid private directory')
        require(name == '.edsoc-deploy' or RELEASE.fullmatch(name), 'Invalid directory name')
        if name in self.listing(parent):
            require(name == '.edsoc-deploy', 'Release directory already exists; use a fresh run attempt')
            return
        try:
            self.call('Fileman', 'mkdir', {'path': parent, 'name': name, 'permissions': '0700'}, api2=True)
        except Uncertain:
            require(name in self.listing(parent), 'Directory creation uncertain; no mutation retried')

    def upload(self, local, directory, name):
        require(directory.startswith(ROOT + '/') and RELEASE.fullmatch(directory[len(ROOT) + 1:]), 'Invalid upload directory')
        require(name in ('worker.mjs', 'request.json', 'activate.json', 'release.zip'), 'Invalid upload filename')
        require(name not in self.listing(directory), 'Upload destination already exists')
        try:
            self.call('Fileman', 'upload_files', {'dir': directory, 'filename': name}, upload=local)
        except Uncertain:
            # Small control files can be compared exactly. Archives are never
            # retried/accepted on size alone: stop for a fresh isolated release.
            present = name in self.listing(directory)
            if name != 'release.zip' and present and self.content(directory, name) == Path(local).read_text():
                return
            raise DeploymentError('Upload uncertain; reconciled directory, no upload retried') from None

    def upload_json(self, value, directory, name):
        with tempfile.NamedTemporaryFile(mode='w', suffix='.json') as file:
            json.dump(value, file)
            file.flush()
            self.upload(file.name, directory, name)

    def extract(self, directory, release):
        require(directory == ROOT + '/' + release and RELEASE.fullmatch(release), 'Invalid extraction destination')
        require(release not in self.listing(directory), 'Extraction target already exists')
        try:
            self.call('Fileman', 'fileop', {'op': 'extract', 'sourcefiles': directory + '/release.zip',
                      'destfiles': directory, 'doubledecode': 0}, api2=True)
        except Uncertain:
            self.listing(directory)  # Reconcile, but a listing cannot prove extraction finished.
            raise DeploymentError('Extraction uncertain; no activation and no extraction retry') from None
        required = {'app.js', 'server.mjs', '.next', 'public', 'archive-media', 'node_modules', 'release-manifest.json'}
        require(required <= self.listing(directory + '/' + release).keys(), 'Extracted files missing')

    def cron(self):
        return self.call('Cron', 'listcron', api2=True, read=True)

    def start(self, command):
        require(not any(row.get('command') == command for row in self.cron()), 'Deployment cron already exists')
        try:
            self.call('Cron', 'add_line', dict(command=command, minute='*', hour='*', day='*', month='*', weekday='*'), api2=True)
        except Uncertain:
            require(sum(row.get('command') == command for row in self.cron()) == 1, 'Cron scheduling uncertain; no retry')

    def stop(self, command):
        matches = [row for row in self.cron() if row.get('command') == command]
        require(len(matches) <= 1, 'Ambiguous cron cleanup')
        if matches:
            try:
                self.call('Cron', 'remove_line', {'line': matches[0]['count']}, api2=True)
            except Uncertain:
                require(not any(row.get('command') == command for row in self.cron()), 'Cron removal uncertain; no retry')

    def wait(self, directory, name, timeout):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if name in self.listing(directory):
                return json.loads(self.content(directory, name))
            time.sleep(10)
        raise DeploymentError('Host worker timed out; inspect private job state before another deployment')


def state_path():
    directory = os.environ.get('RUNNER_TEMP')
    require(directory and Path(directory).is_dir(), 'RUNNER_TEMP must be an existing private temporary directory')
    return Path(directory) / 'edsoc-deployment.json'


def save_state(state):
    file = state_path()
    file.write_text(json.dumps(state))
    file.chmod(0o600)


def prepare(api):
    commit = os.environ.get('GITHUB_SHA', '')
    release = 'r-' + commit + '-' + os.environ.get('GITHUB_RUN_ID', '') + '-' + os.environ.get('GITHUB_RUN_ATTEMPT', '')
    require(RELEASE.fullmatch(release), 'Invalid GitHub release identity')
    request = {'release': release, 'commit': commit, 'basePath': os.environ.get('DEPLOY_BASE_PATH', ''),
               'htaccess': os.environ.get('DEPLOY_HTACCESS', ''), 'expires': int((time.time() + 7200) * 1000)}
    api.call('Variables', 'get_user_information', read=True)
    print('cPanel authentication verified; preparing private inspection job.', flush=True)
    api.mkdir(HOME, '.edsoc-deploy')
    api.mkdir(ROOT, release)
    directory = ROOT + '/' + release
    command = NODE + ' ' + directory + '/worker.mjs ' + directory + ' >/dev/null 2>&1'
    save_state({'request': request, 'directory': directory, 'command': command})
    api.upload(Path(__file__).with_name('cpanel-worker.mjs'), directory, 'worker.mjs')
    api.upload_json(request, directory, 'request.json')
    api.start(command)
    print('Private inspection worker scheduled; waiting for hosting validation.', flush=True)
    inspection = api.wait(directory, 'inspection.json', 240)
    require(inspection.get('status') == 'ready', 'Hosting inspection failed; verify mapping, Node 22, private configuration and cron access. Set DEPLOY_HTACCESS and DEPLOY_BASE_PATH if ambiguous.')
    request['inspection'] = inspection
    save_state({'request': request, 'directory': directory, 'command': command})
    base = inspection['basePath']
    require(base == '' or re.fullmatch(r'/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*', base), 'Invalid discovered public path')
    require(re.fullmatch(r'22\.\d+\.\d+', inspection['nodeVersion']), 'Invalid hosting Node version')
    with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
        output.write('base_path=' + base + '\nnode_version=' + inspection['nodeVersion'] + '\nrelease=' + release + '\n')
    print('Passenger mapping and Node runtime verified before build.')


def validate_archive(file, release, commit, base):
    with zipfile.ZipFile(file) as archive:
        names = archive.namelist()
        require(not any(stat.S_ISLNK(info.external_attr >> 16) for info in archive.infolist()), 'Archive symlinks are not allowed')
        require(len(names) == len(set(names)), 'Duplicate archive entries')
        require(all(name.startswith(release + '/') and not any(part in ('..', '.') for part in name.split('/'))
                    and '\\' not in name for name in names), 'Archive path outside release')
        require(not any(re.search(r'(^|/)(\.env[^/]*|\.data|accounts\.json)(/|$)', name) for name in names), 'Private data in deployment archive')
        manifest = json.loads(archive.read(release + '/release-manifest.json'))
        require(manifest['commit'] == commit and manifest['basePath'] == base, 'Archive belongs to another build')
        files = {name[len(release) + 1:]: hashlib.sha256(archive.read(name)).hexdigest()
                 for name in names if not name.endswith('/') and name != release + '/release-manifest.json'}
        require(files == manifest['files'], 'Archive integrity failed')


def deploy(api):
    state = json.loads(state_path().read_text())
    request, directory = state['request'], state['directory']
    require(directory == ROOT + '/' + request['release'] and RELEASE.fullmatch(request['release']), 'Invalid stored deployment state')
    file = Path(os.environ['RUNNER_TEMP']) / 'release.zip'
    validate_archive(file, request['release'], request['commit'], request['inspection']['basePath'])
    # Authenticate again immediately before mutations; worker rechecks mapping.
    api.call('Variables', 'get_user_information', read=True)
    api.upload(file, directory, 'release.zip')
    print('Release upload confirmed; extracting into private staging.', flush=True)
    api.extract(directory, request['release'])
    print('Extraction confirmed; starting host validation, backup and activation.', flush=True)
    api.upload_json(request, directory, 'activate.json')
    result = api.wait(directory, 'result.json', 2400)
    require(result.get('status') == 'success', 'Host deployment failed; inspect the private result.json for phase and rollback status')
    require(result.get('commit') == request['commit'], 'Wrong deployment result')
    print('Deployment verified; one verified private backup retained on the hosting account.')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['prepare', 'deploy', 'cleanup'])
    args = parser.parse_args()
    api = CPanel()
    if args.command == 'prepare':
        prepare(api)
    elif args.command == 'deploy':
        deploy(api)
    elif state_path().exists():
        state = json.loads(state_path().read_text())
        directory = state['directory']
        require(directory.startswith(ROOT + '/') and RELEASE.fullmatch(directory[len(ROOT) + 1:]), 'Invalid stored cleanup path')
        expected = NODE + ' ' + directory + '/worker.mjs ' + directory + ' >/dev/null 2>&1'
        require(state['command'] == expected, 'Invalid stored cron command')
        api.stop(expected)


if __name__ == '__main__':
    try:
        main()
    except DeploymentError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    except Exception:
        # Never print API responses, subprocess commands, config, or tracebacks.
        print('Deployment stopped due to an unexpected local or API response error.', file=sys.stderr)
        sys.exit(1)
