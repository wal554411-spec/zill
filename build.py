#!/usr/bin/env python3
# يجمع مجلد src في ملف index.html واحد (هو اللي يدخل في الـAPK)
# الاستعمال: python build.py
import re, pathlib
root = pathlib.Path(__file__).parent
src = root / 'src'
read = lambda p: (src / p).read_text(encoding='utf-8')
html = read('index.html')

# التنسيق داخل الصفحة
html = re.sub(r'<link rel="stylesheet" href="(css/[^"]+)">', lambda m: '<style>' + read(m[1]) + '</style>', html)

# ملفات الأصول وكود اللعبة: كتل لا تتنفذ حتى يطلبها المُحمِّل
files = re.findall(r"'((?:assets|js)/[^']+\.js)'", html)
assert files, 'قائمة الملفات غير موجودة'
blocks = []
for f in files:
    code = read(f)
    assert '</script' not in code.lower(), f
    blocks.append(f'<script type="text/zill" data-f="{f}">{code}</script>\n')

old = 's.src=f;s.onload=ok;s.onerror=()=>{BOOT.fail(\'تعذر تحميل \'+f);no(f)};document.body.append(s)'
new = 'const b=document.querySelector(\'script[data-f="\'+f+\'"]\');if(!b){BOOT.fail(\'ملف ناقص \'+f);return no(f)}s.textContent=b.textContent;b.remove();document.body.append(s);ok()'
assert html.count(old) == 1
html = html.replace(old, new)

# الكتل توضع قبل المُحمِّل
i = html.rindex('<script>', 0, html.index(new))
html = html[:i] + ''.join(blocks) + html[i:]
(root / 'index.html').write_text(html, encoding='utf-8')
print('index.html', round(len(html.encode()) / 1e6, 1), 'MB,', len(files), 'ملف')
