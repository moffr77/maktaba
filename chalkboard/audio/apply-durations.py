#!/usr/bin/env python3
"""بيوصل الصوت بالسكربتات:
   - يقرأ durations.csv اللي gen-audio.sh طلّعه
   - يحط audioDir + audioMs في كل درس
   - يتأكد إن كل ملف mp3 موجود وحجمه معقول
الاستخدام:  python3 audio/apply-durations.py [ملف-الدروس.json]
"""
import csv, json, os, sys

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(BASE)
CSV = os.path.join(BASE, 'durations.csv')
JSON = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'shots/curriculum/whiteboards-3-lessons-CLEANED.json')

MAP = {'chem-6-1': 0, 'chem-7-2': 1, 'chem-5-1': 2}   # اسم مجلد الصوت -> ترتيب الدرس

if not os.path.exists(CSV):
    sys.exit('مفيش durations.csv — شغّل gen-audio.sh الأول')

durs = {}
with open(CSV, encoding='utf-8') as f:
    for row in csv.DictReader(f):
        try:
            durs.setdefault(row['lesson'], {})[int(row['step'])] = int(round(float(row['seconds']) * 1000))
        except (KeyError, ValueError):
            continue

lessons = json.load(open(JSON, encoding='utf-8'))
if isinstance(lessons, dict):
    lessons = [lessons]

missing = []
for folder, idx in MAP.items():
    if folder not in durs:
        missing.append(folder + ' (مفيش صفوف في CSV)')
        continue
    les = lessons[idx]
    les['audioDir'] = 'audio/' + folder
    les['audioMs'] = {str(k): v for k, v in sorted(durs[folder].items())}
    for step in les.get('steps', []):
        n = step.get('n')
        if n is None:
            continue
        path = os.path.join(BASE, folder, f'{n}.mp3')
        if not os.path.exists(path) or os.path.getsize(path) < 2000:
            missing.append(f'{folder}/{n}.mp3')
        else:
            step['audioMs'] = durs[folder].get(n, 0)

json.dump(lessons, open(JSON, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('اتحدّث:', JSON)
for folder, idx in MAP.items():
    got = lessons[idx].get('audioMs', {})
    print(f'  {folder}: {len(got)} مقطع، أطول مدة {max(got.values())/1000 if got else 0:.1f} ث')
if missing:
    print('ناقص/مش سليم:'); [print('  -', m) for m in missing]
    sys.exit(1)
print('كل الملفات موجودة ✔')
