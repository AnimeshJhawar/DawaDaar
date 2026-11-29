"""Builds public/catalogue/medicines.json from the A-Z Medicine Dataset of India (CC BY-SA 4.0).
Source: https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india (mirror: github.com/junioralive/Indian-Medicine-Dataset).
Run: python3 -I scripts/catalogue.py <path to indian_medicine_data.csv> public/catalogue
Keeps medicines still sold (not discontinued), one row per distinct name, grouped by brand (the first word), and
splits brands into one file per first two letters of their sound skeleton, the same key src/domain/catalogue.ts computes.
Writes <dir>/<key>.json ({brand: [[label, form, unit, packSize, salt, mrp, makerIndex], ...]}) and <dir>/makers.json."""
import csv, json, re, sys


def label(name):
    # "Pantocid 20 Tablet" -> "Pantocid 20"; "Augmentin 625 Duo Tablet" -> "Augmentin 625 Duo"
    words = name.split()
    for i, w in enumerate(words):
        if i > 0 and w.lower().strip('.') in ('tablet', 'tablets', 'capsule', 'capsules', 'syrup', 'injection', 'suspension', 'cream', 'gel', 'ointment', 'drop', 'drops', 'solution', 'powder', 'lotion', 'spray', 'inhaler', 'sachet', 'granules', 'soap', 'shampoo', 'respules', 'rotacap', 'infusion', 'oral', 'liquid', 'kit', 'paste', 'patch', 'lozenges', 'expectorant', 'linctus', 'mouthwash', 'emulsion', 'suppository', 'jelly', 'serum'):
            return ' '.join(words[:i]), ' '.join(words[i:]).lower()
    return name, ''

def pack(lbl):
    # "strip of 15 tablets" -> ("strip", 15); "bottle of 100 ml Syrup" -> ("bottle", 1); "tube of 20 gm" -> ("tube", 1)
    l = lbl.lower()
    m = re.match(r'strip of (\d+)', l)
    if m: return 'strip', int(m.group(1))
    if l.startswith('tube'): return 'tube', 1
    return 'bottle', 1

def salt(a, b):
    parts = [re.sub(r'\s+', ' ', x).strip() for x in (a, b) if x and x.strip()]
    return ' + '.join(parts)

def skeleton(w):
    # Same rules as skeleton() in src/domain/match.ts.
    s = re.sub(r'[^a-z0-9]', '', w.lower())
    s = s.replace('ph', 'f')
    s = re.sub(r'c(?=[eiy])', 's', s).replace('c', 'k').replace('q', 'k').replace('z', 'j').replace('w', 'v').replace('x', 'ks')
    s = re.sub(r'[aeiouyh]', '', s)
    return re.sub(r'(.)\1+', r'\1', s)

def main(src, dst):
    brands, mfrs, mfr_ix, seen = {}, [], {}, set()
    with open(src, encoding='utf-8') as f:
        for r in csv.DictReader(f):
            if r['Is_discontinued'].strip().upper() == 'TRUE': continue
            name = re.sub(r'\s+', ' ', r['name']).strip()
            if not name or name.lower() in seen: continue
            seen.add(name.lower())
            lab, form = label(name)
            brand = re.sub(r'[^a-z0-9]', '', name.split()[0].lower())
            if len(brand) < 3: continue
            unit, size = pack(r['pack_size_label'])
            mf = re.sub(r'\s+', ' ', r['manufacturer_name']).strip()
            if mf not in mfr_ix: mfr_ix[mf] = len(mfrs); mfrs.append(mf)
            try: mrp = round(float(r['price(₹)']), 2)
            except ValueError: mrp = 0
            brands.setdefault(brand, []).append([lab, form, unit, size, salt(r['short_composition1'], r['short_composition2']), mrp, mfr_ix[mf]])
    import os
    os.makedirs(dst, exist_ok=True)
    shards = {}
    for brand, rows in brands.items():
        k = skeleton(brand)[:2]
        if k: shards.setdefault(k, {})[brand] = rows
    for k, v in shards.items():
        with open(os.path.join(dst, f'{k}.json'), 'w', encoding='utf-8') as f: json.dump(v, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(dst, 'makers.json'), 'w', encoding='utf-8') as f: json.dump(mfrs, f, ensure_ascii=False, separators=(',', ':'))
    # The list of files, so the app never asks for one that does not exist.
    with open(os.path.join(dst, 'keys.json'), 'w', encoding='utf-8') as f: json.dump(sorted(shards), f, separators=(',', ':'))
    print(f'{len(seen)} medicines, {len(brands)} brands, {len(mfrs)} makers, {len(shards)} files')

if __name__ == '__main__': main(sys.argv[1], sys.argv[2])
