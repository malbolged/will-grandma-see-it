# Draws the title as a cross-stitch sampler: every x is one stitch.
F={'W':"10001 10001 10001 10101 10101 11011 10001",'i':"010 000 110 010 010 010 111",'l':"110 010 010 010 010 010 111",'G':"01110 10001 10000 10111 10001 10001 01110",'r':"0000 0000 1011 1100 1000 1000 1000",'a':"0000 0000 0110 0001 0111 1001 0111",'n':"0000 0000 1110 1001 1001 1001 1001",'d':"0001 0001 0111 1001 1001 1001 0111",'m':"00000 00000 11010 10101 10101 10101 10101",'S':"01111 10000 10000 01110 00001 00001 11110",'e':"0000 0000 0110 1001 1111 1000 0111",'I':"111 010 010 010 010 010 111",'t':"010 010 111 010 010 010 011",'?':"01110 10001 00001 00110 00100 00000 00100",' ':"00 00 00 00 00 00 00"}
R,G,Y,B='#c8323c','#2f6b4f','#d79a2b','#3a5f8f'
W,H=101,47; S=[]
def put(x,y,c): S.append((x,y,c))
def text(s,y,c):
    w=sum(len(F[ch].split()[0])+1 for ch in s)-1; x=(W-w)//2
    for ch in s:
        rows=F[ch].split()
        for j,r in enumerate(rows):
            for i,b in enumerate(r):
                if b=='1': put(x+i,y+j,c)
        x+=len(rows[0])+1
text('Will Grandma',11,R); text('See It?',22,G)
def pat(rows,x,y,m):
    for j,r in enumerate(rows):
        for i,ch in enumerate(r):
            if ch in m: put(x+i,y+j,m[ch])
house=["....r....","...rrr...","..rrrrr..",".rrrrrrr.","rrrrrrrrr",".bbbbbbb.",".byybyyb.",".byybyyb.",".bbbbbbb.",".bbbggbb.",".bbbggbb."]
tree=["...g...","..ggg..","..ggg..",".ggggg.",".ggggg.","ggggggg","...b..."]
heart=["rr.rr","rrrrr",".rrr.","..r.."]
bird=["..bb...",".bybb..","bbbbbbb","..bbbb.","...y..."]
m={'r':R,'g':G,'y':Y,'b':B}
pat(house,46,31,m)
for x in (14,24,70,80): pat(tree,x,35,m)
pat(heart,34,36,m); pat(heart,62,36,m); pat(bird,9,14,m); pat([r[::-1] for r in bird],85,14,m)
for x in range(4,W-4): put(x,42,G if x%2 else Y)
# border: a running zigzag with little flowers
for x in range(2,W-2):
    k=(x-2)%8; y=[0,1,2,3,3,2,1,0][k]
    for yy in (2+y,H-3-y):
        put(x,yy,R if k in(3,4) else G)
for y in range(6,H-6):
    k=(y-6)%6; d=[0,1,2,2,1,0][k]
    put(2+d,y,R if k in(2,3) else G); put(W-3-d,y,R if k in(2,3) else G)
c=10; o=[f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W*c} {H*c}" role="img" aria-label="Will Grandma See It?"><defs><pattern id="w" width="{c}" height="{c}" patternUnits="userSpaceOnUse"><rect width="{c}" height="{c}" fill="#efe9dc"/><path d="M0 0h1.6v1.6H0zM{c-1.6} 0h1.6v1.6h-1.6zM0 {c-1.6}h1.6v1.6H0zM{c-1.6} {c-1.6}h1.6v1.6h-1.6z" fill="#cfc6b3"/></pattern></defs><rect width="{W*c}" height="{H*c}" fill="url(#w)"/>']
for col in (R,G,Y,B):
    seen={(x,y) for x,y,k in S if k==col}
    a=''.join(f'M{x*c+1} {y*c+1}l8 8' for x,y in sorted(seen)); b=''.join(f'M{x*c+9} {y*c+1}l-8 8' for x,y in sorted(seen))
    o.append(f'<path d="{a}" stroke="{col}" stroke-opacity=".72" stroke-width="3.4" stroke-linecap="round"/><path d="{b}" stroke="{col}" stroke-width="3.4" stroke-linecap="round"/>')
open('house/public/sampler.svg','w').write(''.join(o)+'</svg>')
