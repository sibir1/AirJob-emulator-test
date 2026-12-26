import subprocess,re,sys,time,os,html,traceback
import xml.etree.ElementTree as ET
API=int(sys.argv[1]); APK=sys.argv[2]; PKG='com.denisairtech.airmaster'; OUT='out'; os.makedirs(OUT,exist_ok=True)
rep=open(f'{OUT}/report.txt','w')
def log(*a):
    s=' '.join(str(x) for x in a); print(s,flush=True); rep.write(s+'\n'); rep.flush()
def adb(*a,t=90,b=False):
    try: r=subprocess.run(['adb',*a],capture_output=True,timeout=t)
    except subprocess.TimeoutExpired: return b'' if b else 'TIMEOUT'
    return r.stdout if b else (r.stdout+r.stderr).decode('utf8','replace')
sh=lambda c,t=90: adb('shell',c,t=t)
n=[0]
def shot(name):
    n[0]+=1; d=adb('exec-out','screencap','-p',b=True); open(f'{OUT}/{n[0]:02d}-{name}.png','wb').write(d)
def nodes():
    for _ in range(4):
        sh('rm -f /sdcard/u.xml'); sh('uiautomator dump /sdcard/u.xml'); x=adb('exec-out','cat','/sdcard/u.xml',b=True).decode('utf8','replace')
        try: root=ET.fromstring(x)
        except Exception: time.sleep(1); continue
        o=[]
        for e in root.iter('node'):
            b=list(map(int,re.findall(r'-?\d+',e.get('bounds','')))) or [0]*4
            o.append(dict(t=e.get('text') or '',d=e.get('content-desc') or '',h=e.get('hint') or '',c=e.get('class').split('.')[-1],p=e.get('package'),id=e.get('resource-id') or '',b=b))
        return o
    return []
def dump(name):
    with open(f'{OUT}/{name}.txt','w') as f:
        for x in nodes():
            if x['t'] or x['d'] or x['id'] or x['c']=='EditText': f.write(f"{x['c']} id={x['id']} b={x['b']} t={x['t']!r} d={x['d']!r}\n")
def find(pat,cls=None,id=None):
    r=[x for x in nodes() if x['b'][2]>x['b'][0] and x['b'][3]>x['b'][1] and (id is None or x['id']==id) and (cls is None or x['c']==cls) and (pat is None or re.search(pat,x['t']) or re.search(pat,x['d']))]
    return r[::-1]
def tapxy(b): sh(f'input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}'); time.sleep(1.2)
def tap(pat=None,id=None,wait=12,must=True):
    e=time.time()+wait
    while time.time()<e:
        r=find(pat,id=id)
        if r: tapxy(r[0]['b']); return True
        time.sleep(1)
    if must: raise AssertionError(f'not found: {pat or id}')
    return False
def has(pat,wait=6):
    e=time.time()+wait
    while time.time()<e:
        if find(pat): return True
        time.sleep(1)
    return False
def typ(id,text):
    tap(id=id); sh("input text '"+text.replace(' ','%s')+"'"); time.sleep(.6)
def hidekb():
    if 'mInputShown=true' in sh('dumpsys input_method'): sh('input keyevent 4'); time.sleep(1.5)
def tapto(pat,goal,id=None,tries=4):
    for i in range(tries):
        tap(pat,id=id); time.sleep(1)
        if goal(): log(f'tap {pat or id}: worked on try {i+1}'); return True
        hidekb()
    raise AssertionError(f'{pat or id}: no effect after {tries} taps')
def alive(): return bool(sh(f'pidof {PKG}').strip())
def front(): return PKG in ''.join(l for l in sh('dumpsys activity activities').splitlines() if 'ResumedActivity' in l)
def calm():
    if find('responding'): tap('^Wait$',wait=2,must=False)
def allow():
    return tap(r'^(Allow|ALLOW|While using the app|Разрешить)$',wait=3,must=False)
def start():
    r=sh(f'am start -W -n {PKG}/.MainActivity'); time.sleep(5); return re.findall(r'(LaunchState|TotalTime|Status): (\S+)',r)
def alarms():
    now=int(sh('date +%s').strip()); o=[]
    for l in sh('dumpsys alarm').splitlines():
        if 'Alarm{' in l and PKG in l:
            m=re.search(r'(?:origWhen|when) (\d{13})',l)
            if m and now-60<int(m[1])/1000<now+30*86400: o.append(time.strftime('%d.%m %H:%M',time.gmtime(int(m[1])/1000))+' UTC '+l.strip()[:60])
    return sorted(set(o))
res=[]
def step(name):
    def deco(f):
        log('\n###',name); calm()
        try: r=f(); res.append((name,'OK' if r is not False else 'FAIL',''))
        except Exception as e: res.append((name,'FAIL',str(e)[:200])); log(traceback.format_exc()[-700:])
        shot(re.sub(r'\W+','_',name)); 
        if res[-1][1]=='FAIL': dump(f'{n[0]:02d}-dump')
        log('   ->',res[-1][1]); return f
    return deco
adb('logcat','-c'); sh('settings put system screen_off_timeout 1800000'); sh('settings put secure show_ime_with_hard_keyboard 1'); sh('settings put global hide_error_dialogs 1')
log('API',API,sh('getprop ro.build.version.release').strip(),'webview',re.findall(r'Current WebView package.*',sh('dumpsys webviewupdate')))


@step('install')
def _(): return 'Success' in adb('install','-r',APK,t=180)
@step('setup')
def _():
    start(); tap('^Русский$'); tapto('^Далее',lambda:find(None,id='obBiz')); typ('obBiz','Denis Air Tech'); hidekb(); tapto('^Далее',lambda:find('^Готово')); tapto('^Готово',lambda:not find('^Готово$'))
    tap('^Клиенты$'); tap('Новый клиент'); typ('cfName','Test Client'); hidekb(); tapto(None,lambda:not find(None,id='cfSave'),id='cfSave'); tap('Test Client'); return True
def job(mins):
    tap('Новый выезд'); time.sleep(1); allow()
    T=time.strftime('%H:%M',time.gmtime(int(sh('date +%s').strip())+mins*60)); tap(id='jStart'); sh('input keyevent 123'); sh('input keyevent 67 67 67 67 67'); sh('input text '+T); time.sleep(1); hidekb(); shot('job_'+T.replace(':','')); tap(id='jSave'); time.sleep(2)
    if find('Всё равно'): tap('Всё равно')
    log('allow',allow()); time.sleep(3); log('now',sh('date').strip(),'job',T,'ALARMS',alarms())
def waitn(sec):
    e=time.time()+sec
    while time.time()<e:
        nt=[l.strip() for l in sh('dumpsys notification --noredact').splitlines()]
        k=[i for i,l in enumerate(nt) if 'NotificationRecord' in l and PKG in l]
        if k: log('FIRED',sh('date').strip(),[l for l in nt[k[0]:k[0]+90] if re.match(r'android\.(title|text)',l)][:4]); sh('cmd statusbar expand-notifications'); time.sleep(2); return True
        time.sleep(5)
    log('not fired',sh('date').strip(),alarms()); return False
@step('real time reminder, app in background')
def _(): job(64); sh('input keyevent 3'); return waitn(420)
@step('tap opens job')
def _():
    tap('Test Client',wait=5); time.sleep(5); return front() and has('Работа завершена')
@step('real time reminder after reboot')
def _():
    sh('cmd statusbar collapse'); sh(f'am force-stop {PKG}'); start(); tap('^Клиенты$'); tap('Test Client'); job(69); time.sleep(5); adb('reboot'); adb('wait-for-device',t=240)
    for _ in range(90):
        if sh('getprop sys.boot_completed').strip()=='1': break
        time.sleep(2)
    log('booted',sh('date').strip(),alarms()); return waitn(720)
open(f'{OUT}/logcat.txt','w').write(adb('logcat','-d','-v','time',t=60)[-6000000:])
log('\n### SUMMARY'); [log(f'{b:5}{a} {c}') for a,b,c in res]
