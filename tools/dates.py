import json,urllib.request,concurrent.futures as c
def g(m):
    try: d=json.load(urllib.request.urlopen(f"https://chromiumdash.appspot.com/fetch_milestone_schedule?mstone={m}"))["mstones"][0]; return m,(d.get("stable_date") or d.get("late_stable_date") or "")[:7]
    except Exception: return m,""
with c.ThreadPoolExecutor(6) as p: r={k:v for k,v in p.map(g,range(49,163)) if v}
json.dump(r,open("house/public/dates.json","w")); print({k:r.get(k) for k in (49,58,67,80,81,85,94,109,144,161)}, [m for m in range(49,163) if m not in r])
