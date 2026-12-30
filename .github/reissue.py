"""One-time, digest-pinned license reissue. No package code is executed."""
import hashlib, json, subprocess, sys, tempfile, zipfile
from pathlib import Path

repo = 'whoisnavneet/call-a-crawl'
spec = json.loads(Path('.github/reissue-assets.json').read_text())
keep = ['v0.9.2', 'v0.9.3-beta.2']
marker = 'Community License v1.0 — licensing-only reissue'
def gh(*args):
    return subprocess.check_output(['gh', *args])

def api(path, **data):
    args = ['api', 'repos/'+repo+'/releases/'+str(path)]
    if data:
        args += ['--method','PATCH']
        return json.loads(subprocess.check_output(['gh', *args, '--input', '-'],input=json.dumps(data).encode()))
    return json.loads(gh(*args))

def check(test, reason):
    if not test:
        raise RuntimeError(reason)

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def repack(src, dst, tag):
    docs = {n:Path('crawler',n).read_bytes() for n in ['LICENSE.txt','TRADEMARK.md','EULA.md','THIRD-PARTY-NOTICES.txt']}
    check(docs['LICENSE.txt']==Path('LICENSE').read_bytes(), 'license mismatch')
    with zipfile.ZipFile(src) as old:
        check(len(set(old.namelist()))==len(old.namelist()), 'duplicate entries')
        check(json.loads(old.read('package.json'))['version']==tag[1:], 'unexpected version')
        check(set(docs).intersection(old.namelist())=={'LICENSE.txt'}, 'unexpected notices')
        lock=json.loads(old.read('package-lock.json'))['packages']
        notices=[docs['THIRD-PARTY-NOTICES.txt'].decode(), 'Production dependency inventory from package-lock.json (includes optional platform variants).']
        for key, item in sorted(lock.items()):
            if not key or item.get('dev'):
                continue
            notices.append(f"{key} {item['version']} — {item['license']}")
        for p in sorted(Path('.github/notices').glob('*.txt')):
            notices.append(p.read_text())
        if 'beta' in tag:
            notices.append(Path('.github/libvips-license.txt').read_text())
            notices.append('Sharp uses libvips. The bundled @img/sharp-libvips packages include LGPL-3.0-or-later components. See node_modules/@img for platform notices. You may modify and replace these shared libraries and debug those modifications. Build scripts and sources: https://github.com/lovell/sharp-libvips/tree/v1.2.4 and https://github.com/libvips/libvips. License texts: https://www.gnu.org/licenses/lgpl-3.0.html and https://www.gnu.org/licenses/gpl-3.0.html')
        docs['THIRD-PARTY-NOTICES.txt']=('\n'.join(notices)+'\n').encode()
        with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED) as new:
            for entry in old.infolist():
                if entry.filename not in docs:
                    import copy
                    new.writestr(copy.copy(entry),old.read(entry))
            for name, body in docs.items():
                new.writestr(zipfile.ZipInfo(name,(2026,12,30,0,0,0)),body)
        with zipfile.ZipFile(dst) as out:
            check(set(out.namelist())==set(old.namelist())|set(docs), 'unexpected file list')
            for n in out.namelist():
                check(out.read(n)==(docs[n] if n in docs else old.read(n)),n)
                if n not in docs:
                    check(out.getinfo(n).external_attr==old.getinfo(n).external_attr,n)
    print('Verified payload',dst.name,flush=True)

def prepare(tag, root):
    rid,expected = spec[tag]
    rel=api(rid)
    check(rel['tag_name']==tag and not rel['draft'] and not rel['immutable'],tag)
    check({a['name']:a['digest'] for a in rel['assets']}=={k:'sha256:'+v for k,v in expected.items()},'asset drift')
    old=root/tag/'old'
    new=root/tag/'new'
    old.mkdir(parents=True)
    new.mkdir()
    gh('release','download',tag,'--repo',repo,'--dir',str(old))
    for name,h in expected.items():
        check(digest(old/name)==h,name)
    sums=[]
    for src in sorted(old.glob('*.zip')):
        dst=new/src.name
        repack(src,dst,tag)
        sums.append(digest(dst)+'  '+src.name+'\n')
    check(len(sums)==6,'expected six ZIPs')
    (new/'SHA256SUMS.txt').write_text(''.join(sums))
    return rel,new

def remove(asset):
    gh('api','--method','DELETE',f"repos/{repo}/releases/assets/{asset['id']}")

def publish(prepared):
    staged=[]
    swapped=[]
    edited=[]
    try:
        for rel, folder in prepared:
            for old in rel['assets']:
                src=folder/old['name']
                temp=folder/('staging-'+src.name)
                src.rename(temp)
                gh('release','upload',rel['tag_name'],str(temp),'--repo',repo)
                asset=next(a for a in api(rel['id'])['assets'] if a['name']==temp.name)
                staged.append((old,asset))
                check(asset['digest']=='sha256:'+digest(temp),temp.name)
        for old,asset in staged:
            api('assets/'+str(old['id']),name='previous-'+old['name'])
            swapped.append((old,asset))
            api('assets/'+str(asset['id']),name=old['name'])
        for rel,folder in prepared:
            live=api(rel['id'])
            for a in rel['assets']:
                n=a['name']
                check(any(x['name']==n and x['digest']=='sha256:'+digest(folder/('staging-'+n)) for x in live['assets']),n)
            body='## '+marker+'\n\nNew downloads include the [Community License](https://crawl.webline.cloud/license/). Free personal and commercial use continues. No application code changed. The ZIP hashes changed. Verify new downloads with the updated SHA256SUMS.txt. Previously acquired copies retain their original terms.\n\n'+rel['body']
            api(rel['id'],body=body)
            edited.append(rel)
    except Exception:
        for rel in edited:
            api(rel['id'],body=rel['body'])
        for old,asset in reversed(staged):
            remove(asset)
            if (old,asset) in swapped:
                api('assets/'+str(old['id']),name=old['name'])
        raise
    for old,asset in staged:
        remove(old)
    for tag,(rid,expected) in spec.items():
        if tag in keep:
            continue
        rel=api(rid)
        check(rel['tag_name']==tag and {a['name'] for a in rel['assets']}==set(expected),tag)
        check(api(rid,draft=True)['draft'],tag)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        prepared=[prepare(t,Path(tmp)) for t in keep]
        if sys.argv[1:]==['--apply']:
            publish(prepared)
