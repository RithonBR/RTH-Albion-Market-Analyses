"""Converte os dumps do jogo (ao-data/ao-bin-dumps) em um JSON compacto para o site.
Saída: public/data/items.json
  items:   [[id, nomePT, nomeEN, tier, categoria, subcategoria]]
  recipes: {idBase: {"a": qtdProduzida, "c": categoriaCraft, "e": {"0": {"f": foco, "r": [[recurso, qtd, semRetorno]]}, "1": ...}}}
  values:  {idRecurso: valorDoItem}
"""
import json, sys, re
src_items, src_names, out = sys.argv[1], sys.argv[2], sys.argv[3]
raw = json.load(open(src_items))['items']
names = json.load(open(src_names))

def as_list(x):
    if x is None: return []
    return x if isinstance(x, list) else [x]

CATS = ['weapon', 'equipmentitem', 'mount', 'consumableitem', 'simpleitem', 'consumablefrominventoryitem', 'farmableitem', 'trackingitem', 'furnitureitem', 'journalitem']
meta, recipes, values = {}, {}, {}

def mid(uid, ench):
    ench = int(ench or 0)
    return uid + ('@' + str(ench) if ench > 0 else '')

def recipe_of(cr):
    """primeira receita (a sem token de facção)"""
    crs = as_list(cr)
    if not crs: return None
    best = None
    for c in crs:
        res = as_list(c.get('craftresource'))
        if not res: continue
        if any('TOKEN' in r['@uniquename'] for r in res):
            if best is None: best = c
            continue
        best = c; break
    if not best: return None
    rr = []
    for r in as_list(best.get('craftresource')):
        rid = mid(r['@uniquename'], r.get('@enchantmentlevel'))
        rr.append([rid, int(float(r['@count'])), 1 if r.get('@maxreturnamount') == '0' else 0])
    return {'f': int(float(best.get('@craftingfocus', 0) or 0)), 'r': rr, 'a': int(float(best.get('@amountcrafted', 1) or 1)),
            's': int(float(best.get('@silver', 0) or 0))}

for cat in CATS:
    for it in as_list(raw.get(cat)):
        uid = it.get('@uniquename')
        if not uid: continue
        meta[uid] = (int(it.get('@tier', 0) or 0), it.get('@shopcategory', ''), it.get('@shopsubcategory1', ''))
        if it.get('@itemvalue'): values[uid] = float(it['@itemvalue'])
        base = recipe_of(it.get('craftingrequirements'))
        if not base: continue
        rec = {'a': base['a'], 'c': it.get('@craftingcategory', ''), 'e': {'0': {'f': base['f'], 'r': base['r']}}}
        for en in as_list((it.get('enchantments') or {}).get('enchantment')):
            lvl = en.get('@enchantmentlevel')
            if en.get('@itemvalue'): values[mid(uid, lvl)] = float(en['@itemvalue'])
            er = recipe_of(en.get('craftingrequirements'))
            if er: rec['e'][str(lvl)] = {'f': er['f'], 'r': er['r']}
        recipes[uid] = rec

# recursos refinados/brutos encantados: valor = base * 2^encanto quando não vier no dump
for uid, v in list(values.items()):
    if '@' in uid: continue
    for e in range(1, 5):
        m = re.match(r'^(T\d_[A-Z]+)$', uid)
        if m: values.setdefault(f'{uid}_LEVEL{e}@{e}', v * 2 ** e)

items = []
for n in names:
    uid = n.get('UniqueName')
    ln = n.get('LocalizedNames') or {}
    if not uid or not ln: continue
    base = uid.split('@')[0]
    if '@' in uid and '_LEVEL' not in uid: continue  # equipamentos encantados: o site gera a partir do base
    t, c, s = meta.get(base, (0, '', ''))
    if not t:
        m = re.match(r'^T(\d)_', uid); t = int(m.group(1)) if m else 0
    items.append([uid, ln.get('PT-BR') or ln.get('EN-US'), ln.get('EN-US', ''), t, c, s])

json.dump({'items': items, 'recipes': recipes, 'values': {k: round(v, 2) for k, v in values.items()}}, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(items), 'itens,', len(recipes), 'receitas,', len(values), 'valores')
