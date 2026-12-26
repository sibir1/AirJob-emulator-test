# Test-only copy of the APK with the fixed web files; signed with a throwaway key on CI.
import zipfile,os
src='apk/AirJob-0.6.32.apk'; zi=zipfile.ZipFile(src); zo=zipfile.ZipFile('fixed-unaligned.apk','w'); done=set()
for i in zi.infolist():
    n=os.path.basename(i.filename); f='www/'+n
    if i.filename.startswith('META-INF/') and i.filename.endswith(('.SF','.RSA','.MF')): continue
    d=zi.read(i)
    if i.filename=='assets/www/'+n and os.path.exists(f): d=open(f,'rb').read(); done.add(n)
    zo.writestr(i,d,compress_type=i.compress_type)
for n in set(os.listdir('www'))-done: zo.write('www/'+n,'assets/www/'+n,zipfile.ZIP_DEFLATED)
zo.close()
