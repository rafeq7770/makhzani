import io,re,sys
html=io.open('index.html',encoding='utf-8').read()
js=io.open('cloud.js',encoding='utf-8').read()
anon=io.open('/tmp/anon.txt',encoding='utf-8').read().strip()
assert anon.startswith('eyJ'), 'anon key missing'
js=js.replace('__ANON_KEY__',anon)

pill_old='<span class="pill">محلي فقط</span>'
assert html.count(pill_old)==1, html.count(pill_old)
html=html.replace(pill_old,'<span class="pill" id="mkzAcctPill">محلي فقط</span>')

anchor='''  <section class="screen" id="moreCard">
    <div class="screen-head">
      <h2 class="screen-title">أدوات إضافية</h2>
    </div>
'''
assert html.count(anchor)==1
box='''    <div class="settings-box" id="mkzAccountBox">
      <h2>الحساب والمزامنة</h2>
      <p class="sub" id="mkzAcctSub">بياناتك دلوقتي على الجهاز ده بس. اعمل حساب وتبقى محفوظة على السيرفر: تفتحها من أي موبايل، ومش بتضيع لو المتصفح اتمسح أو الموبايل ضاع.</p>
      <div id="mkzSignedOut">
        <div class="grid">
          <div><label for="mkzEmail">البريد الإلكتروني</label><input id="mkzEmail" type="email" dir="ltr" autocomplete="email" placeholder="name@example.com"></div>
          <div><label for="mkzPass">كلمة السر</label><input id="mkzPass" type="password" dir="ltr" autocomplete="current-password" placeholder="6 حروف على الأقل"></div>
        </div>
        <div class="btnrow no-print my8">
          <button class="btn" id="mkzSignIn" type="button">دخول</button>
          <button class="btn ghost" id="mkzSignUp" type="button">حساب جديد</button>
        </div>
      </div>
      <div id="mkzSignedIn" hidden>
        <p class="sub" id="mkzWho"></p>
        <p class="sub" id="mkzSyncLine"></p>
        <div class="btnrow no-print my8">
          <button class="btn" id="mkzSyncNow" type="button">زامن الآن</button>
          <button class="btn ghost" id="mkzExport" type="button">نزّل نسخة</button>
          <button class="btn ghost" id="mkzRestoreBackup" type="button">رجّع نسخة احتياطية</button>
          <button class="btn ghost" id="mkzSignOut" type="button">تسجيل الخروج</button>
        </div>
      </div>
      <p class="sub" id="mkzMsg" role="status" aria-live="polite"></p>
    </div>
'''
html=html.replace(anchor,anchor+box)

assert html.count('</body>')==1
html=html.replace('</body>','<script>\n'+js+'\n</script>\n</body>')

io.open('index.html','w',encoding='utf-8').write(html)
print('patched, size',len(html))
