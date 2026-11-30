# Checks JADX output for an Android app against its published Java source: for each
# source file, are its classes and methods in the decompiled file at the same path?
# R8 can remove unused methods and inline small ones, so some misses are expected
# in a minified build; the report lists them so they can be looked at.
# Usage: python3 -I check_java_decomp.py <jadx-sources-dir> <source-root>...
import re, sys, os, glob
jadx, roots = sys.argv[1], sys.argv[2:]
strip = lambda s: re.sub(r'/\*.*?\*/', '', re.sub(r'//[^\n]*', '', s), flags=re.S)
# a method declaration: modifiers/return type, name, '(' ... ')' then '{' or 'throws' or ';'
METH = re.compile(r'^\s*(?:(?:public|protected|private|static|final|abstract|synchronized|native|default)\s+)*'
                  r'(?:<[^>]*>\s*)?[\w.<>\[\],? ]+\s+(\w+)\s*\([^;{)]*\)\s*(?:throws [\w., ]+)?\s*[{;]', re.M)
KW = {'if', 'for', 'while', 'switch', 'catch', 'return', 'new', 'else', 'synchronized'}
files = cls_tot = cls_ok = m_tot = m_ok = 0
missing_files, missing = [], []
for root in roots:
    for f in glob.glob(root + '/**/*.java', recursive=True):
        rel = os.path.relpath(f, root)
        files += 1
        src = strip(open(f, encoding='utf-8', errors='replace').read())
        d = os.path.join(jadx, rel)
        if not os.path.exists(d):
            missing_files.append(rel); continue
        dec = open(d, encoding='utf-8', errors='replace').read()
        for c in set(re.findall(r'\b(?:class|interface|enum)\s+(\w+)', src)):
            cls_tot += 1
            ok = re.search(r'\b(?:class|interface|enum) ' + c + r'\b', dec) is not None
            cls_ok += ok
            if not ok: missing.append(rel + ': class ' + c)
        for m in set(METH.findall(src)) - KW:
            m_tot += 1
            ok = re.search(r'\b' + m + r'\s*\(', dec) is not None
            m_ok += ok
            if not ok: missing.append(rel + ': ' + m + '()')
print(f'source files: {files}, with a decompiled file at the same path: {files - len(missing_files)}')
print(f'classes: {cls_ok}/{cls_tot}   methods: {m_ok}/{m_tot}')
print('files with no decompiled counterpart:', missing_files[:10], '...' if len(missing_files) > 10 else '')
print('first missing names:', missing[:25])
