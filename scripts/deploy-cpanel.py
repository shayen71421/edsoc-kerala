#!/usr/bin/env python3
"""Deploy with cPanel file APIs only. No cron, SSH or public execution endpoint.

Reads retry; uncertain mutations are reconciled before any further operation.
A private journal and interlock make interrupted activation recoverable.
"""
import argparse
from contextlib import closing, contextmanager, ExitStack
import signal
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import time
from urllib.parse import urlsplit
import zipfile

import requests
from requests.adapters import HTTPAdapter

HOME = '/home2/edsockcieeekeral'
ROOT = HOME + '/.edsoc-deploy'
NODE = HOME + '/edsoc-node-runtime/bin/node'
APP = HOME + '/edsoc-next-stable'
DATA = HOME + '/.edsoc-cms-data'
CONFIG = HOME + '/.edsoc-preview.env'
LOCK = ROOT + '/active.lock'
ORIGIN = 'https://edsockc.ieeekerala.org'
BACKUP = re.compile(r'backup-\d{4}-\d{2}-\d{2}-r-[a-f0-9]{40}-[0-9]+-[0-9]+\Z')
RELEASE = re.compile(r'r-[a-f0-9]{40}-[0-9]+-[0-9]+\Z')
CONNECT_TIMEOUT = 120
READ_TIMEOUT = 300
MUTATION_TIMEOUT = 900


class DeploymentError(Exception):
    """Only fixed, non-secret messages may be printed."""


class Uncertain(DeploymentError):
    pass


def require(condition, message):
    if not condition:
        raise DeploymentError(message)


@contextmanager
def request_deadline(seconds):
    # The deployment CLI is single-threaded on Linux. Requests' read timeout alone
    # cannot bound a slow streamed response or upload's total elapsed time.
    def expired(*_):
        raise Uncertain('cPanel operation deadline exceeded; server state may have changed')
    previous = signal.signal(signal.SIGALRM, expired)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)


def api_result(response, api2=False, operation=''):
    if api2:
        result = response.get('cpanelresult', {})
        require(result.get('event', {}).get('result') in (1, '1') and not result.get('error'), 'cPanel API operation failed')
        data = result.get('data')
        require(isinstance(data, list), 'Invalid cPanel API response')
        if operation == 'fileop':
            require(bool(data), 'cPanel returned no operation results')
        for row in data:
            require(not row.get('err') and not row.get('error'), 'cPanel per-file operation failed')
            if operation in ('mkdir', 'search'):
                require(not row.get('reason'), 'cPanel filesystem operation failed')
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
        self.session = requests.Session()
        # Avoid .netrc overriding token authentication or implicit proxy credentials.
        self.session.trust_env = False
        self.session.headers['Authorization'] = 'cpanel ' + self.username + ':' + self.token
        self.session.mount('https://', HTTPAdapter(max_retries=0, pool_connections=1, pool_maxsize=1, pool_block=True))

    def close(self):
        self.session.close()

    def call(self, module, operation, params=None, *, api2=False, read=False, upload=None):
        params = dict(params or {})
        endpoint = '/execute/' + module + '/' + operation
        if api2:
            endpoint = '/json-api/cpanel'
            params.update(cpanel_jsonapi_user=self.username, cpanel_jsonapi_apiversion=2,
                          cpanel_jsonapi_module=module, cpanel_jsonapi_func=operation)
        require(not (upload and read), 'Upload cannot be a read operation')
        limit = READ_TIMEOUT if read else MUTATION_TIMEOUT
        attempts = 4 if read else 1
        for attempt in range(attempts):
            started = time.monotonic()
            try:
                with request_deadline(limit), ExitStack() as stack:
                    options = {'params' if read else 'data': params}
                    if upload:
                        file = stack.enter_context(open(upload, 'rb'))
                        options = {'data': {'dir': params['dir'], 'overwrite': '0'},
                                   'files': {'file-1': (params['filename'], file, 'application/zip')}}
                    response = stack.enter_context(self.session.request(
                        'GET' if read else 'POST', self.host + endpoint, **options,
                        timeout=(CONNECT_TIMEOUT, limit), allow_redirects=False,
                        stream=True, verify=self.session.verify))
                    # Fully consume even error responses before returning the connection.
                    response.content
                    response.raise_for_status()
                    if 300 <= response.status_code < 400:
                        raise Uncertain('cPanel redirect refused; server state may have changed')
                    parsed = response.json()
            except requests.exceptions.SSLError:
                failure = Uncertain('cPanel TLS verification or handshake failed; inspect server state')
            except requests.exceptions.ConnectTimeout:
                failure = Uncertain('cPanel connection timeout; inspect server state')
            except requests.exceptions.Timeout:
                failure = Uncertain('cPanel response timeout; server state may have changed')
            except requests.exceptions.HTTPError as error:
                failure = Uncertain(f'cPanel HTTP {error.response.status_code}; server state may have changed')
            except ValueError:
                failure = Uncertain('cPanel returned invalid JSON; inspect server state')
            except requests.exceptions.RequestException:
                failure = Uncertain('cPanel connection or response interrupted; server state may have changed')
            except Uncertain as error:
                failure = error
            else:
                return api_result(parsed, api2, operation)
            # Only code-owned names, categories and timing; never payloads or raw exceptions.
            print(f'{module}/{operation}: attempt {attempt + 1}/{attempts}, '
                  f'{time.monotonic() - started:.1f}s: {failure}', file=sys.stderr, flush=True)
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

    def exists(self, target):
        return Path(target).name in self.listing(str(Path(target).parent))

    def mkdir(self, parent, name, *, existing=False):
        target = parent + '/' + name
        managed(target)
        if self.exists(target):
            require(existing, 'Private directory already exists; inspect the previous run')
            require(self.listing(parent)[name].get('type') == 'dir', 'Managed directory is not a directory')
            return
        try:
            self.call('Fileman', 'mkdir', {'path': parent, 'name': name, 'permissions': '0700'}, api2=True)
        except Uncertain:
            self.listing(parent)
            raise DeploymentError('Directory creation uncertain; no retry') from None

    def write(self, target, content, *, routing=False):
        if routing:
            require(re.fullmatch(re.escape(HOME) + r'/public_html/(?:[A-Za-z0-9_-]+/)?\.htaccess', target), 'Invalid routing write')
        else:
            require(target == APP + '/tmp/restart.txt' or target.startswith(ROOT + '/'), 'Invalid write destination')
        safe_path(target)
        params = {'dir': str(Path(target).parent), 'file': Path(target).name, 'content': content}
        try:
            self.call('Fileman', 'save_file_content', params)
        except Uncertain:
            require(self.content(params['dir'], params['file']) == content, 'Write uncertain; contents differ, no retry')
        require(self.content(params['dir'], params['file']) == content, 'Written file verification failed')

    def upload(self, local, directory, name):
        managed(directory)
        require(re.fullmatch(r'[A-Za-z0-9_.-]+', name) and name not in ('.', '..'), 'Invalid upload filename')
        require(name not in self.listing(directory), 'Upload destination already exists')
        try:
            self.call('Fileman', 'upload_files', {'dir': directory, 'filename': name}, upload=local)
        except Uncertain:
            self.listing(directory)
            raise DeploymentError('Upload uncertain; reconciled directory, no upload retried') from None

    def extract(self, directory, release):
        require(directory == ROOT + '/' + release and RELEASE.fullmatch(release), 'Invalid extraction destination')
        require(release not in self.listing(directory), 'Extraction target already exists')
        try:
            self.call('Fileman', 'fileop', {'op': 'extract', 'sourcefiles': directory + '/release.zip',
                      'destfiles': directory, 'doubledecode': 0}, api2=True)
        except Uncertain:
            self.listing(directory)
            raise DeploymentError('Extraction uncertain; no activation and no extraction retry') from None
        required = {'app.js', 'server.mjs', '.next', 'public', 'archive-media', 'node_modules', 'release-manifest.json'}
        require(required <= self.listing(directory + '/' + release).keys(), 'Extracted files missing')

    def fileop(self, operation, source, destination):
        safe_path(source)
        safe_path(destination)
        require(operation in ('copy', 'rename'), 'Unsupported operation')
        if operation == 'copy':
            managed(destination)
        else:
            require(source == APP or source.startswith(ROOT + '/'), 'Invalid move source')
            require(destination == APP or destination.startswith(ROOT + '/'), 'Invalid move destination')
        require(self.exists(source) and not self.exists(destination), 'Source or destination changed before file operation')
        try:
            self.call('Fileman', 'fileop', {'op': operation, 'sourcefiles': source,
                      'destfiles': destination, 'doubledecode': 0}, api2=True)
        except Uncertain:
            # A completed rename is unambiguous. A partial copy is not.
            if operation != 'rename' or self.exists(source) or not self.exists(destination):
                raise DeploymentError('File operation uncertain; reconciled paths, no retry') from None
        require(self.exists(destination), 'File operation destination missing')
        if operation == 'rename':
            require(not self.exists(source), 'Rename source still exists')

    def delete(self, target):
        managed(target)
        require(target != ROOT, 'Refusing to delete deployment root')
        if not self.exists(target):
            return
        try:
            self.call('Fileman', 'delete_file', {'path': target})
        except Uncertain:
            require(not self.exists(target), 'Deletion uncertain; path still exists, no retry')
        require(not self.exists(target), 'Deleted path still exists')

    def tree(self, directory):
        safe_path(directory)
        rows = self.call('Fileman', 'search', {'dir': directory, 'recursive': 1,
                         'attributes': 'size|type|mode|mtime', 'mimeinfo': 0}, api2=True, read=True)
        result = {}
        for row in rows:
            file = row.get('file', '')
            require(file == directory or file.startswith(directory + '/'), 'Inventory escaped the requested directory')
            require(row.get('type') in ('file', 'dir'), 'Symlink or special file in managed tree')
            if row['type'] == 'file':
                result[file[len(directory) + 1:]] = {'size': int(row.get('size') or 0), 'mtime': int(row.get('mtime') or 0)}
        return result


def safe_path(target):
    require(isinstance(target, str) and target.startswith(HOME + '/') and str(Path(target)) == target
            and all(part not in ('.', '..') for part in target.split('/'))
            and re.fullmatch(r'[A-Za-z0-9_./-]+', target), 'Unsafe filesystem path')


def managed(target):
    safe_path(target)
    require(target == ROOT or target.startswith(ROOT + '/'), 'Path outside private deployment directory')


def validate_state(state):
    release = state.get('release', '')
    require(state.get('method') == 'file-api-v1' and RELEASE.fullmatch(release), 'Invalid deployment journal')
    require(state.get('commit') == release[2:42] and state.get('directory') == ROOT + '/' + release, 'Invalid deployment identity')
    backup = state.get('backup', '')
    require(Path(backup).parent == Path(ROOT) and BACKUP.fullmatch(Path(backup).name)
            and backup.endswith('-' + release), 'Invalid backup path')
    mapping = state.get('mapping', {})
    route = mapping.get('htaccess', '')
    require(re.fullmatch(r'public_html/[A-Za-z0-9_-]+/\.htaccess', route), 'Invalid journal routing path')
    require(route in mapping.get('routing', {}) and set(mapping['routing']) <= {route, 'public_html/.htaccess'}, 'Invalid routing backup map')
    require(state.get('phase') in ('prepared', 'staged', 'locked', 'maintenance', 'backed-up', 'activating', 'verified', 'complete', 'rolled-back'), 'Invalid deployment phase')


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def inspect(api, base_override='', route_override=''):
    home_entries = api.listing(HOME)
    for name in [Path(APP).name, Path(DATA).name]:
        require(home_entries.get(name, {}).get('type') == 'dir', 'Application or shared data directory missing or symlinked')
    require(home_entries.get(Path(CONFIG).name, {}).get('type') == 'file', 'Private environment file missing or symlinked')
    config_mode = int(home_entries[Path(CONFIG).name]['mode'])
    require(config_mode & 0o077 == 0, 'Private environment file must be owner-only')
    configuration = api.content(HOME, Path(CONFIG).name)
    data_setting = re.findall(r'^\s*EDSOC_DATA_DIR\s*=\s*([^\r\n]+)', configuration, re.M)
    require(len(data_setting) == 1 and data_setting[0].strip().strip('\"\'') == DATA,
            'Private environment must reference the existing shared CMS directory')
    public = api.listing(HOME + '/public_html')
    candidates = [route_override] if route_override else ['public_html/kerala-edsoc/.htaccess', 'public_html/education-society/.htaccess']
    found = []
    for relative in candidates:
        require(re.fullmatch(r'public_html/[A-Za-z0-9_-]+/\.htaccess', relative), 'Invalid DEPLOY_HTACCESS')
        folder = relative.split('/')[1]
        if folder not in public:
            continue
        require(public[folder].get('type') == 'dir', 'Routing directory must not be a symlink')
        directory = HOME + '/public_html/' + folder
        entry = api.listing(directory).get('.htaccess')
        if not entry:
            continue
        require(entry.get('type') == 'file', 'Routing must be a regular file')
        text = api.content(directory, '.htaccess')
        def directive(name):
            matches = re.findall(r'^\s*' + name + r'\s+(?:"([^"\r\n]+)"|([^\s#]+))\s*(?:#.*)?$', text, re.M | re.I)
            require(len(matches) <= 1, 'Ambiguous Passenger mapping')
            return (matches[0][0] or matches[0][1]) if matches else None
        if directive('PassengerAppRoot') != APP:
            continue
        require(directive('PassengerNodejs') == NODE and directive('PassengerStartupFile') in (None, 'app.js'), 'Unexpected Passenger runtime or startup file')
        base = directive('PassengerBaseURI')
        require(not base or not base_override or base == base_override, 'DEPLOY_BASE_PATH conflicts with Passenger')
        base = base or base_override
        require(base and re.fullmatch(r'/(?:[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*)?', base), 'Set DEPLOY_BASE_PATH explicitly after verifying the public URL')
        routing = {relative: digest(text)}
        if '.htaccess' in public:
            require(public['.htaccess'].get('type') == 'file', 'Ancestor routing must be a regular file')
            routing['public_html/.htaccess'] = digest(api.content(HOME + '/public_html', '.htaccess'))
        found.append({'basePath': '' if base == '/' else base, 'htaccess': relative, 'routing': routing})
    require(len(found) == 1, 'Set DEPLOY_HTACCESS and DEPLOY_BASE_PATH: the active mapping is missing or ambiguous')
    found[0]['oldBuild'] = api.content(APP + '/.next', 'BUILD_ID').strip()
    found[0]['oldCommit'] = json.loads(api.content(APP, 'release.json'))['commit'] if api.exists(APP + '/release.json') else None
    found[0]['configHash'] = digest(configuration)
    return found[0]


def state_path():
    directory = os.environ.get('RUNNER_TEMP')
    require(directory and Path(directory).is_dir(), 'RUNNER_TEMP must be an existing private temporary directory')
    return Path(directory) / 'edsoc-deployment.json'


def local_state(state):
    file = state_path()
    file.write_text(json.dumps(state))
    file.chmod(0o600)


def record(api, state, phase):
    state['phase'] = phase
    local_state(state)
    api.write(state['directory'] + '/state.json', json.dumps(state))
    print('Deployment phase: ' + phase, flush=True)


def prepare(api):
    commit = os.environ.get('GITHUB_SHA', '')
    release = 'r-' + commit + '-' + os.environ.get('GITHUB_RUN_ID', '') + '-' + os.environ.get('GITHUB_RUN_ATTEMPT', '')
    require(RELEASE.fullmatch(release), 'Invalid release identity')
    api.call('Variables', 'get_user_information', read=True)
    mapping = inspect(api, os.environ.get('DEPLOY_BASE_PATH', ''), os.environ.get('DEPLOY_HTACCESS', ''))
    api.mkdir(HOME, '.edsoc-deploy', existing=True)
    require(not api.exists(LOCK), 'A deployment interlock exists; recover the previous run first')
    api.mkdir(ROOT, release)
    state = {'method': 'file-api-v1', 'release': release, 'commit': commit, 'directory': ROOT + '/' + release,
             'backup': ROOT + '/backup-' + datetime.now(timezone.utc).strftime('%Y-%m-%d') + '-' + release,
             'mapping': mapping}
    record(api, state, 'prepared')
    with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
        output.write('base_path=' + mapping['basePath'] + '\nrelease=' + release + '\n')
    print('Passenger mapping verified through cPanel; no cron required.', flush=True)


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
        require(manifest['platform'] == 'linux' and manifest['arch'] == 'x64' and manifest['nodeVersion'].startswith('22.'), 'Build must target Node 22 on Linux x64')
        return manifest


def validate_stage(api, state, manifest):
    stage = state['directory'] + '/' + state['release']
    require(json.loads(api.content(stage, 'release-manifest.json')) == manifest, 'Staged manifest differs from uploaded build')
    tree = api.tree(stage)
    tree.pop('release-manifest.json', None)
    require({key: value['size'] for key, value in tree.items()} == manifest['sizes'], 'Staged files are missing or truncated')
    for name in ['app.js', 'server.mjs', 'package.json', '.next/BUILD_ID', '.next/required-server-files.json', 'release.json']:
        require(name in manifest['files'], 'Required release file missing')
        text = api.content(stage + '/' + str(Path(name).parent), Path(name).name) if '/' in name else api.content(stage, name)
        require(digest(text) == manifest['files'][name], 'Required staged file checksum mismatch')
    for directory in ['public/', 'archive-media/', '.next/static/', 'node_modules/@img/sharp-linux-x64/', 'node_modules/@img/sharp-libvips-linux-x64/']:
        require(any(name.startswith(directory) for name in tree), 'Required static or native dependency missing')
    config = json.loads(api.content(stage + '/.next', 'required-server-files.json'))
    require(config['config']['basePath'] == state['mapping']['basePath'], 'Staged Next.js base path mismatch')


def http_status(url):
    result = subprocess.run(['curl', '--silent', '--proto', '=https', '--connect-timeout', '120', '--max-time', '300',
                             '--output', os.devnull, '--write-out', '%{http_code}', url], capture_output=True, timeout=305)
    require(result.returncode == 0, 'Unable to verify maintenance response')
    return result.stdout.decode()


def verify_health(base, commit=None):
    env = {key: value for key, value in os.environ.items() if not key.startswith('CPANEL_')}
    command = ['node', str(Path(__file__).with_name('deployment-checks.mjs')), base]
    if commit:
        command.append(commit)
    # The health helper emits only fixed check labels, safe reasons and numeric codes.
    result = subprocess.run(command, env=env, stdout=subprocess.DEVNULL, timeout=1500)
    require(result.returncode == 0, 'Public health verification failed')


def fingerprint(api, directory):
    tree = api.tree(directory)
    names = [name for name in tree if name.endswith('.json')]
    def read(name):
        parent = str(Path(name).parent)
        text = api.content(directory if parent == '.' else directory + '/' + parent, Path(name).name)
        json.loads(text)  # Reject truncated JSON; never save its contents on the runner.
        return name, digest(text)
    hashes = dict(map(read, names))
    return {'files': tree, 'json': hashes}


def copied_snapshot(source, copied):
    return (source['json'] == copied['json'] and
            {key: value['size'] for key, value in source['files'].items()} ==
            {key: value['size'] for key, value in copied['files'].items()})


def wait_for_writers(api):
    for _ in range(20):
        if not api.exists(DATA + '.lock'):
            return
        time.sleep(2)
    raise DeploymentError('CMS write lock did not drain; backup aborted')


def copy_backup(api, state):
    destination = state['backup']
    before = fingerprint(api, DATA)
    api.fileop('copy', DATA, destination + '/data')
    copied = fingerprint(api, destination + '/data')
    after = fingerprint(api, DATA)
    require(before == after and copied_snapshot(before, copied) and not api.exists(DATA + '.lock'), 'CMS changed during snapshot; activation aborted')
    api.fileop('copy', APP, destination + '/application')
    def app_files(tree):
        return {key: value['size'] for key, value in tree.items() if not key.startswith(('.next/cache/', 'tmp/'))}
    require(app_files(api.tree(APP)) == app_files(api.tree(destination + '/application')), 'Application backup is incomplete')
    config = api.listing(HOME)[Path(CONFIG).name]
    api.fileop('copy', CONFIG, destination + '/private.env')
    require(int(api.listing(destination)['private.env'].get('size') or 0) == int(config.get('size') or 0), 'Private configuration backup is incomplete')
    current = api.listing(HOME)[Path(CONFIG).name]
    require((config.get('mtime'), config.get('size')) == (current.get('mtime'), current.get('size')), 'Private configuration changed during backup')
    require(digest(api.content(destination, 'private.env')) == state['mapping']['configHash'] == digest(api.content(HOME, Path(CONFIG).name)), 'Private configuration checksum changed')
    api.write(destination + '/backup-manifest.json', json.dumps({'method': 'file-api-v1', 'release': state['release'],
              'data': copied, 'routing': state['mapping']['routing'], 'oldBuild': state['mapping']['oldBuild']}))


def restart(api):
    if not api.exists(APP + '/tmp'):
        # The only managed directory created outside ROOT is Passenger's restart directory.
        api.call('Fileman', 'mkdir', {'path': APP, 'name': 'tmp', 'permissions': '0755'}, api2=True)
    api.write(APP + '/tmp/restart.txt', datetime.now(timezone.utc).isoformat())


def restore_routing(api, state):
    for index, relative in enumerate(state['mapping']['routing']):
        content = api.content(state['backup'], 'routing-' + str(index) + '.htaccess')
        require(digest(content) == state['mapping']['routing'][relative], 'Saved routing checksum mismatch')
        if relative == state['mapping']['htaccess']:
            api.write(HOME + '/' + relative, content, routing=True)
        else:
            # Ancestor rules may belong to other applications; never overwrite them.
            require(digest(api.content(str(Path(HOME + '/' + relative).parent), '.htaccess')) == digest(content), 'Ancestor routing changed during deployment')


def recover(api, state, health=verify_health):
    validate_state(state)
    if not api.exists(LOCK):
        return
    owner = json.loads(api.content(LOCK, 'owner.json'))
    require(owner['release'] == state['release'], 'Another deployment owns the interlock')
    if state['phase'] in ('verified', 'complete', 'rolled-back'):
        api.delete(LOCK)
        return
    directory = state['directory']
    previous = directory + '/previous'
    if api.exists(previous):
        require(api.content(previous + '/.next', 'BUILD_ID').strip() == state['mapping']['oldBuild'], 'Previous application identity changed')
        if api.exists(APP):
            api.fileop('rename', APP, directory + '/failed')
        api.fileop('rename', previous, APP)
        restart(api)
    else:
        require(api.exists(APP) and api.content(APP + '/.next', 'BUILD_ID').strip() == state['mapping']['oldBuild'], 'Application state is uncertain; manual recovery required')
    if state['phase'] not in ('prepared', 'staged', 'locked'):
        restore_routing(api, state)
    health(state['mapping']['basePath'], state['mapping'].get('oldCommit'))
    record(api, state, 'rolled-back')
    api.delete(LOCK)


def cleanup_verified(api, state):
    validate_state(state)
    require(state['phase'] == 'verified', 'Cleanup requires a verified deployment')
    for name in api.listing(ROOT):
        target = ROOT + '/' + name
        if target in (state['directory'], state['backup'], LOCK):
            continue
        if BACKUP.fullmatch(name) and api.exists(target + '/verified.json'):
            marker = json.loads(api.content(target, 'verified.json'))
            if marker.get('method') == 'file-api-v1':
                api.delete(target)
        elif RELEASE.fullmatch(name) and api.exists(target + '/state.json'):
            old = json.loads(api.content(target, 'state.json'))
            if old.get('method') == 'file-api-v1' and old.get('phase') in ('complete', 'rolled-back'):
                api.delete(target)
    for name in ['previous', 'release.zip']:
        api.delete(state['directory'] + '/' + name)
    record(api, state, 'complete')
    api.delete(LOCK)


def activate(api, state, health=verify_health, status=http_status):
    validate_state(state)
    directory = state['directory']
    mapping = state['mapping']
    require(inspect(api, mapping['basePath'] or '/', mapping['htaccess']) == mapping, 'Passenger mapping or original build changed')
    health(mapping['basePath'], mapping.get('oldCommit'))
    api.mkdir(ROOT, 'active.lock')
    api.write(LOCK + '/owner.json', json.dumps({'release': state['release']}))
    record(api, state, 'locked')
    try:
        api.mkdir(ROOT, Path(state['backup']).name)
        for index, (relative, expected) in enumerate(mapping['routing'].items()):
            api.fileop('copy', HOME + '/' + relative, state['backup'] + '/routing-' + str(index) + '.htaccess')
            require(digest(api.content(state['backup'], 'routing-' + str(index) + '.htaccess')) == expected, 'Routing changed before backup')
        route = HOME + '/' + mapping['htaccess']
        original = api.content(str(Path(route).parent), '.htaccess')
        require(digest(original) == mapping['routing'][mapping['htaccess']], 'Routing changed before maintenance')
        record(api, state, 'maintenance')  # Journal intent before changing the live file.
        maintenance = '# Temporary EdSoc deployment maintenance\nRewriteEngine On\nRewriteRule ^ - [R=503,L]\n' + original
        api.write(route, maintenance, routing=True)
        for suffix in ['', '/admin']:
            require(status(ORIGIN + mapping['basePath'] + suffix + '?deploy-check=' + str(time.time_ns())) == '503', 'Maintenance response was not enforced')
        wait_for_writers(api)
        copy_backup(api, state)
        record(api, state, 'backed-up')
        require(api.content(str(Path(route).parent), '.htaccess') == maintenance, 'Routing changed during backup')
        record(api, state, 'activating')
        api.fileop('rename', APP, directory + '/previous')
        api.fileop('rename', directory + '/' + state['release'], APP)
        restart(api)
        restore_routing(api, state)
        health(mapping['basePath'], state['commit'])
    except Exception:
        try:
            recover(api, state, health)
        except Exception:
            raise DeploymentError('Deployment failed and automatic recovery could not finish; keep the interlock and restore the private previous application and routing') from None
        raise DeploymentError('Deployment failed; original application and routing restored, current CMS data retained') from None
    api.write(state['backup'] + '/verified.json', json.dumps({'method': 'file-api-v1', 'commit': state['commit']}))
    record(api, state, 'verified')
    cleanup_verified(api, state)


def stage_release(api):
    state = json.loads(state_path().read_text())
    validate_state(state)
    file = Path(os.environ['RUNNER_TEMP']) / 'release.zip'
    manifest = validate_archive(file, state['release'], state['commit'], state['mapping']['basePath'])
    api.call('Variables', 'get_user_information', read=True)
    api.upload(file, state['directory'], 'release.zip')
    print('Upload confirmed; extracting privately.', flush=True)
    api.extract(state['directory'], state['release'])
    validate_stage(api, state, manifest)
    record(api, state, 'staged')
    return state


def deploy(api):
    state = stage_release(api)
    activate(api, state)
    print('Deployment verified; one dated private backup retained.', flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['prepare', 'stage', 'deploy', 'recover'])
    args = parser.parse_args()
    with closing(CPanel()) as api:
        if args.command == 'prepare':
            prepare(api)
        elif args.command == 'deploy':
            deploy(api)
        elif args.command == 'stage':
            stage_release(api)
            print('Private staging verified; no application activation requested.', flush=True)
        elif state_path().exists():
            local = json.loads(state_path().read_text())
            require(RELEASE.fullmatch(local['release']) and local['directory'] == ROOT + '/' + local['release'], 'Invalid recovery state')
            state = json.loads(api.content(local['directory'], 'state.json'))
            require(state['directory'] == local['directory'] and state['release'] == local['release'], 'Remote journal identity mismatch')
            recover(api, state)


def interrupted(*_):
    raise DeploymentError('Deployment interrupted')


if __name__ == '__main__':
    signal.signal(signal.SIGTERM, interrupted)
    try:
        main()
    except DeploymentError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    except Exception:
        print('Deployment stopped due to an unexpected local or API response error; raw details suppressed.', file=sys.stderr)
        sys.exit(1)
