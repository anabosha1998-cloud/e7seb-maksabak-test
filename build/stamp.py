#!/usr/bin/env python3
"""بصمة المحتوى لروابط ملفات الموقع.

كل رابط سكربت أو ستايل في index.html بياخد ?v=<أول 10 حروف من sha256 لمحتوى الملف>.
أي تغيير في الملف بيغيّر الرابط لوحده، فمفيش رقم نسخة بيتنسى يتغيّر بإيد،
ومفيش متصفح بيفضل شغّال على نسخة قديمة من نفس الرابط بعد النشر.

قبل كل نشر:
    python3 build/stamp.py            # يكتب البصمات الجديدة في index.html
    python3 build/stamp.py --check    # يتأكد بس: كود الخروج 1 لو فيه بصمة قديمة
"""
import hashlib
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX = ROOT / 'index.html'

PATTERNS = [
    (re.compile(r'src="(js/[^"?]+\.js)(?:\?v=[^"]*)?"'), 'src'),
    (re.compile(r'href="(fix82\.css)(?:\?v=[^"]*)?"'), 'href'),
]


def digest(rel):
    path = ROOT / rel
    if not path.is_file():
        raise SystemExit('ملف مش موجود: ' + rel)
    return hashlib.sha256(path.read_bytes()).hexdigest()[:10]


def main(argv):
    check = '--check' in argv[1:]
    html = INDEX.read_text(encoding='utf-8')
    out = html
    stale = []

    for pattern, attr in PATTERNS:
        def repl(m, attr=attr):
            rel = m.group(1)
            want = '%s?v=%s' % (rel, digest(rel))
            if m.group(0) != '%s="%s"' % (attr, want):
                stale.append(want)
            return '%s="%s"' % (attr, want)
        out = pattern.sub(repl, out)

    if check:
        if stale:
            for item in stale:
                print('قديمة: ' + item)
            return 1
        print('تمام: كل البصمات مطابقة لمحتوى الملفات')
        return 0

    if out != html:
        INDEX.write_text(out, encoding='utf-8')
        for item in stale:
            print('اتختمت: ' + item)
    else:
        print('مفيش تغيير')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
