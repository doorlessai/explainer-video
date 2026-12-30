"""words.json (narration in use) + storyclock.json (reference read) -> cues.js, clock_ref.js, clock_now.js"""
import json, sys
def load(p): return [x for x in json.load(open(p))['words'] if x['type']=='word' and not (x['text'].startswith('[') or x['text'].endswith(']'))]
ref=load('storyclock.json'); now=load('assets/words.json')
assert len(ref)==len(now),(len(ref),len(now))
bad=[(a['text'],b['text']) for a,b in zip(ref,now) if a['text']!=b['text']]; print('word mismatches:',bad)
E=('।','?','!','...',',')
idx=[0]+[i+1 for i,w in enumerate(ref[:-1]) if w['text'].endswith(E)]
json_js=lambda n,d: open(n,'w').write('export default '+json.dumps(d,ensure_ascii=False)+';\n')
json_js('clock_ref.js',[ref[i]['start'] for i in idx]+[ref[-1]['end']]); json_js('clock_now.js',[now[i]['start'] for i in idx]+[now[-1]['end']])
cues=[];cur=[]
for x in now:
    cur.append([x['text'].replace('...','…'),x['start'],x['end']]); n=len(' '.join(c[0] for c in cur)); t=x['text']
    if t[-1] in '।?!' or t.endswith('...') or (t[-1]==',' and n>=10): cues.append(cur);cur=[]
out=[]
for c in cues:
    if len(' '.join(q[0] for q in c))>50: k=len(c)//2; out+=[c[:k],c[k:]]
    else: out.append(c)
json_js('cues.js',out); print(len(out),'cues, end',now[-1]['end'])
