"""Package verified files only. Never include a user's workspace or credentials."""
from pathlib import Path
import json, re, sys, zipfile

root = Path('crawler')
version = json.loads((root / 'package.json').read_text())['version']
assert re.fullmatch(r'\d+\.\d+\.\d+(-beta\.\d+)?', version)
lock = json.loads((root / 'package-lock.json').read_text())
assert version == lock['version'] == lock['packages']['']['version']
def dependency_notices():
    if Path('LICENSE').read_text(encoding='utf-8') != (root/'LICENSE.txt').read_text(encoding='utf-8'):
        raise ValueError('Root and desktop license differ')
    approved = {'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD'}
    lines = [(root/'THIRD-PARTY-NOTICES.txt').read_text(encoding='utf-8')]
    installed = set()
    for key, entry in sorted(lock['packages'].items()):
        if not key or entry.get('dev'):
            continue
        package = root / key
        if entry.get('optional') and not package.exists():
            continue
        manifest = json.loads((package/'package.json').read_text(encoding='utf-8'))
        name, number, license_id = manifest['name'], manifest['version'], manifest.get('license')
        special = ((name == 'axe-core' and number == '4.10.3' and license_id == 'MPL-2.0')
                   or (name.startswith('@img/sharp-libvips-') and number == '1.2.4' and license_id == 'LGPL-3.0-or-later')
                   or (name.startswith('@img/sharp-win32-') and number == '0.34.5' and license_id == 'Apache-2.0 AND LGPL-3.0-or-later'))
        if ((license_id not in approved and not special) or license_id != entry.get('license')
                or number != entry['version'] or key.split('node_modules/')[-1] != name):
            raise ValueError(f'Review dependency and license before shipping {key} {number} ({license_id})')
        installed.add(package)
        notices = sorted(p for p in package.iterdir() if p.is_file()
                         and re.fullmatch(r'(licen[cs]e|copying|notice)([.-].*)?', p.name, re.I))
        if not any(p.name.lower().startswith(('licen', 'copying')) for p in notices):
            fallback = Path('.github/notices') / (name.replace('/', '-') + '-' + number + '.txt')
            if name.startswith('@img/sharp-') and special:
                fallback = Path('.github/libvips-license.txt')
            if not fallback.is_file():
                raise ValueError(f'Missing license for {key} {number}')
            notices.append(fallback)
        lines.append(f'\n{name} {number} ({license_id}) — {key}')
        for notice in notices:
            text = notice.read_text(encoding='utf-8').strip()
            if not text or notice.is_symlink():
                raise ValueError(f'Invalid notice {notice}')
            lines.append(text)
    if not installed:
        raise ValueError('No installed dependencies found')
    for manifest in (root/'node_modules').rglob('package.json'):
        folder = manifest.parent
        if folder.parent.name == 'node_modules' or (folder.parent.name.startswith('@') and folder.parent.parent.name == 'node_modules'):
            if folder not in installed:
                raise ValueError(f'Unexpected package {folder}. Run npm prune --omit=dev')
    return '\n\n'.join(lines) + '\n'

notices = dependency_notices()
edition = sys.argv[1]
required = ['EULA.md','TRADEMARK.md','package.json','package-lock.json','LICENSE.txt','README.md','RELEASE-NOTES.md',
            'start.cmd','start.sh','upgrade.cmd','upgrade.sh','upgrade.mjs','UPGRADE.md',
            'config.env.example','dist/cli.js','dist/server.js','public/index.html','test/upgrade.test.js']
folders = ['dist','public','docs','deploy','test']
if edition != 'Standard':
    folders.append('node_modules')
    required += ['bin/node.exe' if edition.startswith('Windows') else 'bin/node', 'bin/NODE-LICENSE.txt']
files = {root / p for p in required}
files.update(root.glob('*.md'))
for subdir in folders:
    files.update(p for p in (root / subdir).rglob('*') if p.is_file() and '.bin' not in p.parts)
assert all(p.is_file() and not p.is_symlink() for p in files)
out = Path('release')
out.mkdir(exist_ok=True)
with zipfile.ZipFile(out / f'Call-a-Crawl-{version}-{edition}.zip','w',zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('THIRD-PARTY-NOTICES.txt', notices)
    for p in sorted(files):
        assert p.name not in ('.env','config.env') and not re.search(r'\.(sqlite3?|db)(-wal|-shm)?$',p.name)
        archive.write(p,p.relative_to(root))
