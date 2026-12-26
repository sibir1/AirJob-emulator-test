# Test-only copy of the APK with the proposed fixes, signed with a throwaway key.
import zipfile,re
src='apk/AirJob-0.6.29.apk'; dst='fixed-unaligned.apk'
def app(s):
    def r(a,b):
        nonlocal s; assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
    r("    CF.addresses = (CF.addresses || []).map(a => {\n      const v = { id: hasId(a.id)","    const addresses = (CF.addresses || []).map(a => {\n      const v = { id: hasId(a.id)")
    r("if (!CF.name && !CF.phone && !CF.addresses.some(a => a.address))","if (!CF.name && !CF.phone && !addresses.some(a => a.address))")
    r("const row = Object.assign({}, cf); delete row._new;\n    cf._saving = true;","const row = Object.assign({}, cf, { addresses }); delete row._new;\n    cf._saving = true;")
    r("String(m.name ?? '')","String(m.name == null ? '' : m.name)")
    r("document.getElementById(panel.id)?.remove();","{ const _p = document.getElementById(panel.id); if (_p) _p.remove(); }")
    return s
def css(s): return re.sub(r'(?<![\w-])inset:0(?=[;}])','top:0;right:0;bottom:0;left:0',s)+'\n'+open('test/fix.css').read()
zi=zipfile.ZipFile(src); zo=zipfile.ZipFile(dst,'w')
for i in zi.infolist():
    d=zi.read(i)
    if i.filename=='assets/www/app.js': d=app(d.decode()).encode()
    if i.filename=='assets/www/style.css': d=css(d.decode()).encode()
    zo.writestr(i,d,compress_type=i.compress_type)
zo.close()
