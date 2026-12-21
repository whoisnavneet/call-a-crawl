"""Package verified files only. Never include a user's workspace or credentials."""
from pathlib import Path
import json, re, sys, zipfile

root = Path('crawler')
version = json.loads((root / 'package.json').read_text())['version']
assert re.fullmatch(r'\d+\.\d+\.\d+(-beta\.\d+)?', version)
lock = json.loads((root / 'package-lock.json').read_text())
assert version == lock['version'] == lock['packages']['']['version']
edition = sys.argv[1]
required = ['package.json','package-lock.json','LICENSE.txt','README.md','RELEASE-NOTES.md',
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
    for p in sorted(files):
        assert p.name not in ('.env','config.env') and not re.search(r'\.(sqlite3?|db)(-wal|-shm)?$',p.name)
        archive.write(p,p.relative_to(root))
