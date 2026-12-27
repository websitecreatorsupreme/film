import json,re
import os
HERE=os.path.dirname(os.path.abspath(__file__));ROOT=os.path.dirname(HERE)
src=open(os.path.join(ROOT,'catalog.js'),encoding='utf-8').read()
m=re.search(r'const FILMS=(\[\[.*?\]\]);\nconst MOODS=(\{.*?\});',src,re.S)
F=json.loads(m.group(1)); M=json.loads(m.group(2))
exec(open(os.path.join(HERE,'courants.py')).read())  # defines L, LAB (and F from films_now, overwritten below)
F=json.loads(m.group(1))
ids={f[0] for f in F}
if 415 not in ids:
    note=("Barbi, jeune épouse délaissée par son mari, se laisse entraîner par une amie dans le Los Angeles de la libération sexuelle du début des années 70 : soirées, clubs, hôtels de luxe. "
          "Anna Biller a tout fait elle-même (rôle principal, scénario, montage, musique, décors, costumes) pour pastiche les comédies sexy et les films Playboy de l'époque, avec un jeu volontairement raide et artificiel. "
          "Un premier film kitsch et féministe, drôle et dérangeant, du même univers que The Love Witch.")
    F.append([415,"Viva","Biller",2007,0,0,1,note,120,-1]); M["415"]="RGL"
ids={f[0] for f in F}
if 416 not in ids:
    F.append([416,"Play Misty for Me","Eastwood",1971,0,0,1,"Dave, animateur de radio à Carmel, passe une nuit avec Evelyn, une auditrice qui lui demande chaque soir de passer « Misty » à l'antenne. Elle devient de plus en plus possessive, puis dangereuse. C'est le premier film réalisé par Clint Eastwood, un thriller psychologique qui a ouvert la voie aux histoires de harceleuse comme Liaison fatale. Le point de vue est celui du héros ; la raison de le voir, c'est Jessica Walter, très forte dans le rôle d'Evelyn.",102,-1]); M["416"]="S"
if 417 not in ids:
    F.append([417,"9 to 5","Higgins",1980,0,0,1,"Violet, Judy et Doralee (Lily Tomlin, Jane Fonda et Dolly Parton, dont c'est le premier film) travaillent dans le même bureau pour un patron sexiste, menteur et hypocrite (Dabney Coleman). Elles trouvent l'occasion de se venger : elles le séquestrent et dirigent l'entreprise à sa place. Une comédie féministe de 1980, vive et très drôle, dont l'idée vient de Jane Fonda, qui l'a aussi produite. La chanson du générique, écrite par Dolly Parton, est devenue un grand succès.",110,-1]); M["417"]="LR"
if 418 not in ids:
    F.append([418,"The Prime of Miss Jean Brodie","Neame",1969,0,0,1,"Édimbourg, années 30. Jean Brodie (Maggie Smith) enseigne dans un pensionnat de filles et n'en fait qu'à sa tête : au lieu du programme, elle parle à ses élèves préférées d'art, de beauté et d'amour, et leur répète que ce sont ses « plus belles années ». Elle entre en conflit avec la directrice (Celia Johnson), et son influence sur les filles finit par se retourner contre elle. Maggie Smith y a gagné l'Oscar de la meilleure actrice. Un portrait de femme charismatique, magnifique et inquiétante, qui n'est ni un modèle ni une caricature ; elle admire notamment Mussolini.",116,-1]); M["418"]="RS"
if 419 not in ids:
    F.append([419,"Picnic at Hanging Rock","Weir",1975,0,0,1,"Le jour de la Saint-Valentin 1900, les pensionnaires d'un collège pour jeunes filles d'élite partent en pique-nique au pied de Hanging Rock, en Australie. Trois élèves et une enseignante montent sur le rocher et ne reviennent pas. Le film ne donne aucune explication : il suit le trouble qui gagne le collège et la directrice (Rachel Roberts). Un film de brume et de chaleur, à l'image de peinture impressionniste, souvent vu comme le début de la nouvelle vague australienne. Rêveur, étrange, sensuel, sans réponse à la fin.",115,-1]); M["419"]="OTC"
if 420 not in ids:
    F.append([420,"Witchfinder General","Reeves",1968,0,0,1,"Angleterre, guerre civile, vers 1645. Matthew Hopkins (Vincent Price), « chasseur de sorcières » autoproclamé, parcourt les campagnes avec son assistant, torture et fait pendre des innocents pour de l'argent et par plaisir. Un jeune soldat jure de se venger. Film d'horreur historique britannique devenu culte, réalisé par Michael Reeves, mort neuf mois après la sortie. Très sombre et très violent, sans consolation ; les femmes y sont surtout des victimes.",87,-1]); M["420"]="S"
if 421 not in ids:
    F.append([421,"Le Mouton enragé","Deville",1974,0,0,1,"Nicolas (Jean-Louis Trintignant), petit employé de banque timide, est poussé par son ami l'écrivain Claude (Jean-Pierre Cassel) à devenir un séducteur et à se servir des femmes pour monter. Avec Romy Schneider, Jane Birkin et Florinda Bolkan. Satire froide et très cynique de la bourgeoisie et de l'ambition, première d'une série de satires de Michel Deville ; le héros se sert des femmes, mais le film vise lui et son milieu. Aussi sorti sous le titre Love at the Top.",105,-1]); M["421"]="LS"
ids={f[0] for f in F}
L['br']+=[418,420]; L['hr']+=[419,420]; L['eu']=L.get('eu',[])+[419,421]

L['cm']=[147,206,309,417]; L['nh']+=[416]; L['fn']+=[416]; L['fe']+=[]
LAB['cm']='Comédie américaine'
L['ca'].append(415); L['fe'].append(415)
L['ca']+= [204,314]; L['hc']+=[336]; L['hr']+=[329]
cour={i:[] for i in ids}
for k,l in L.items():
    for i in l:
        if i in ids and k not in cour[i]: cour[i].append(k)
byid={f[0]:f for f in F}
for i,f in byid.items():
    if f[4] and 'dc' not in cour[i]: cour[i].append('dc')
    if not cour[i]: cour[i].append('co' if f[3]>=2005 else 'eu')
cast={}
for l in open(os.path.join(HERE,'cast.txt'),encoding='utf-8'):
    if l.strip():
        a,b=l.strip().split(':',1); cast[int(a)]=b
assert set(cast)==ids,(ids-set(cast),set(cast)-ids)
# durée à vérifier : conservée
out='const FILMS='+json.dumps(F,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+';\n'
out+='const MOODS='+json.dumps({str(k):M[str(k)] for k in sorted(int(x) for x in M)},separators=(',',':'))+';\n'
out+='const COURANTS='+json.dumps(LAB,ensure_ascii=False,separators=(',',':'))+';\n'
out+='const COUR='+json.dumps({str(i):','.join(cour[i]) for i in sorted(cour)},separators=(',',':'))+';\n'
out+='const CAST='+json.dumps({str(i):cast[i] for i in sorted(cast)},ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+';\n'
open(os.path.join(ROOT,'catalog.js'),'w',encoding='utf-8').write(out)
import collections
c=collections.Counter(k for v in cour.values() for k in v)
print(len(F),{LAB[k]:n for k,n in c.most_common()})
