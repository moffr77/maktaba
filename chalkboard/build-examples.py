#!/usr/bin/env python3
"""بيولّد assets/examples.js من ملفات examples/*.json
   (عشان المحتوى يفضل في ملفات JSON برّه الكود)"""
import json, os
BASE = os.path.dirname(os.path.abspath(__file__))
ORDER = ['water-cycle.json', 'cell.json']
items = []
for name in ORDER:
    p = os.path.join(BASE, 'examples', name)
    with open(p, encoding='utf-8') as f:
        obj = json.load(f)
    items.append(json.dumps(obj, ensure_ascii=False, indent=2))
head = ('/* ملف مولّد تلقائياً من examples/*.json - شغّل build-examples.py بعد أي تعديل\n'
        '   الأمثلة دي للشكل بس؛ أي سكربت من المنهج بيتحمّل من ملف JSON أو لصق. */\n'
        'window.CHALK_EXAMPLES = [\n')
out = head + ',\n'.join(items) + '\n];\n'
with open(os.path.join(BASE, 'assets', 'examples.js'), 'w', encoding='utf-8') as f:
    f.write(out)
print('wrote assets/examples.js', len(out), 'bytes,', len(items), 'examples')
