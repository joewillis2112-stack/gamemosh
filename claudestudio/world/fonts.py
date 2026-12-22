"""Typefaces cut down to the letters a game uses, as CSS with the font inside: python world/fonts.py out.css "Family=file.ttf[:weights]" ..."""
import base64, io, sys
from fontTools import subset
from fontTools.ttLib import TTFont
CHARS = ''.join(map(chr, range(32, 127))) + '·—–’‘“”…é'
out = []
for a in sys.argv[2:]:
    fam, f = a.split('='); f, _, style = f.partition(':'); o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern', 'liga']; t = subset.load_font(f, o); s = subset.Subsetter(o); s.populate(text=CHARS); s.subset(t); b = io.BytesIO(); subset.save_font(t, b, o)
    w = '100 900' if 'fvar' in t else '400'; out.append(f'@font-face{{font-family:"{fam}";font-weight:{w};font-style:{style or "normal"};font-display:swap;src:url(data:font/woff2;base64,{base64.b64encode(b.getvalue()).decode()}) format("woff2")}}'); print(fam, len(b.getvalue()) // 1024, 'KB')
open(sys.argv[1], 'w').write(''.join(out))
