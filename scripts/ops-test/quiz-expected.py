# The expected numbers for the Quiz dashboard tests (scripts/ops-test/ads-quiz.mjs, ads-quiz-api.mjs, ads-quiz.cjs): an INDEPENDENT port, in another language, of the synthetic population in
# lib/ops/reportfixture.js (REPORT_TEST_SET=rich: 300 finished quizzes, 140 who only started), counted the plain way. A person's number i decides everything about them.
#   python3 scripts/ops-test/quiz-expected.py   writes quiz-expected.json next to it. Periods: a person finished d days ago is in the last N days when d <= N-1, and in the N days before when N <= d <= 2N-1.
import json,collections
RASAS=['shringara','hasya','karuna','raudra','vira','bhayanaka','bibhatsa','adbhuta']
W20=['vira']*5+['shringara']*4+['karuna']*3+['raudra']*3+['hasya']*2+['bhayanaka','bibhatsa','adbhuta']
W10=['shringara']*3+['vira']*2+['karuna']*2+['raudra','hasya','adbhuta']
SEC={'vira':['karuna','shringara'],'shringara':['vira','karuna'],'karuna':['shringara','raudra'],'raudra':['vira','karuna'],'hasya':['vira','adbhuta'],'bhayanaka':['karuna','raudra'],'bibhatsa':['raudra','bhayanaka'],'adbhuta':['hasya','vira']}
STAGE=['new','intermittent','daily_short','daily_long','twice_daily','mature'];DRAW=['stillness','devotion','meaning','emotion','study','energy','creativity']
EDGE=['boredom','doubt','skeptic','restlessness','unsafe','seeking','consistency'];FAM=['new','read','studied','teacher']
ROLES=['yoga_teacher','meditation_teacher','therapist','somatic','health','academic','student','creative','coach','clergy','seeker','other']
HEARD=['social','podcast','tarka','friend','search','member','other'];P=['dhyana','pranayama','asana','mantra','study','puja','mauna','none']
COUNTRY=['US']*5+['GB']*2+['CA','AU','DE'];DEVICE=['mobile','mobile','desktop','tablet','mobile']
def person(i):
    g='A' if i<200 else 'B' if i<270 else 'C'
    days=1+i%85 if g=='A' else 95+(i-200)%80 if g=='B' else 200+(i-270)*2
    a=W20[i%20] if g=='A' else W10[(i-200)%10] if g=='B' else RASAS[(i-270)%8]
    m=i%4
    src=['meta','newsletter','instagram',''][m]
    camp=('kali-winter-2027' if i%8==0 else 'practice-report-lead') if m==0 else ['','weekly','organic',''][m]
    med=['paid_social','email','social',''][m]
    skipped=i%10==9
    draw=[DRAW[i%7],DRAW[(i+3)%7]] if i%5==0 else [DRAW[i%7]]
    edge='restlessness' if a=='vira' and i%3!=0 else EDGE[i%7]
    roles=None if skipped else sorted(set([ROLES[i%12]]+(['seeker'] if i%3==0 else [])))
    return dict(i=i,days=days,a=a,a2=SEC[a][1 if i%4==0 else 0],stage=STAGE[i%6],draw=sorted(set(draw)),edge=edge,fam=FAM[i%4],roles=roles,
      heard=None if skipped else HEARD[(i*3)%7],p=sorted(set([P[i%8]]+([P[(i+2)%8]] if i%3==0 else []))),
      src=src,med=med,camp=camp,country=None if i%25==24 else COUNTRY[i%10],device=DEVICE[i%5],viewed=i%3!=0,pay=i%9==0,checkout=i%27==0)
people=[person(i) for i in range(300)]
ghosts=[dict(days=1+k%85 if k<100 else 95+k%80,device=['desktop','mobile'][k%2] if k<100 else 'mobile') for k in range(140)]
# current = days 0..n-1 ago (today counts as day 0): d<=n-1 ; previous = n..2n-1
def cur(f): n=int(f); return lambda d: d<=n-1
def prev(f): n=int(f); return lambda d: n<=d<=2*n-1
out={}
for f in ['30','90','365','all']:
    c=(lambda d:True) if f=='all' else cur(f); p=(lambda d:False) if f=='all' else prev(f)
    R={}
    ps=[x for x in people if c(x['days'])]; pp=[x for x in people if p(x['days'])]
    R['total']=[len(ps),len(pp)]
    def cnt(lst,key): 
        o=collections.Counter()
        for x in lst:
            v=key(x)
            for y in (v if isinstance(v,list) else [v]):
                if y is not None: o[y]+=1
        return dict(o)
    R['rasa']=[cnt(ps,lambda x:x['a']),cnt(pp,lambda x:x['a'])]
    R['second']=[cnt(ps,lambda x:x['a2']),cnt(pp,lambda x:x['a2'])]
    R['pairs']=cnt(ps,lambda x:x['a']+'>'+x['a2'])
    for q in ['stage','draw','edge','fam','roles','heard','p']:
        R[q]=[cnt(ps,lambda x:x[q]),cnt(pp,lambda x:x[q])]
        R[q+'_n']=[sum(1 for x in ps if x[q] not in (None,[])),sum(1 for x in pp if x[q] not in (None,[]))]
    # crosstab rasa x edge, stage, roles (current only)
    for q in ['stage','edge','roles','draw']:
        ct={}
        for x in ps:
            v=x[q]
            for y in (v if isinstance(v,list) else [v]):
                if y is not None: ct.setdefault(x['a'],collections.Counter())[y]+=1
        R['x_'+q]={k:dict(v) for k,v in ct.items()}
        bs=collections.Counter()
        for x in ps:
            if x[q] not in (None,[],''): bs[x['a']]+=1
        R['base_'+q]=dict(bs)
    R['source']=[cnt(ps,lambda x:x['src']),cnt(pp,lambda x:x['src'])]
    R['campaign']=[cnt(ps,lambda x:x['camp']),cnt(pp,lambda x:x['camp'])]
    R['country']=[cnt(ps,lambda x:x['country']),cnt(pp,lambda x:x['country'])]
    ct={}
    for x in ps: ct.setdefault(x['src'],collections.Counter())[x['a']]+=1
    R['x_source']={k:dict(v) for k,v in ct.items()}
    # events
    def started(win_):
        s=sum(1 for x in people if win_(x['days']))+sum(1 for g in ghosts if win_(g['days'])); return s
    R['started']=[started(c),started(p)]
    R['email']=R['total']
    R['viewed']=[sum(1 for x in ps if x['viewed']),sum(1 for x in pp if x['viewed'])]
    R['pay']=[sum(1 for x in ps if x['pay']),sum(1 for x in pp if x['pay'])]
    R['checkout']=[sum(1 for x in ps if x['checkout']),sum(1 for x in pp if x['checkout'])]
    dev=[collections.Counter(),collections.Counter()]
    for x in people:
        if c(x['days']): dev[0][x['device']]+=1
        if p(x['days']): dev[1][x['device']]+=1
    for g in ghosts:
        if c(g['days']): dev[0][g['device']]+=1
        if p(g['days']): dev[1][g['device']]+=1
    R['device']=[dict(dev[0]),dict(dev[1])]
    out[f]=R
# weekly (12 weeks) and monthly are computed by the test script from days (see weeks.json) -> emit raw day histogram
out['days']=[x['days'] for x in people]
json.dump(out,open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'quiz-expected.json'),'w'),sort_keys=True,separators=(',',':'))
for f in ['30','90','365','all']: 
    R=out[f]; print(f,R['total'],R['started'],sorted(R['rasa'][0].items(),key=lambda t:(-t[1],t[0])),R['rasa'][1])
print(out['90']['pairs'])
