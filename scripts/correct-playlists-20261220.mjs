// Correction complète des playlists (20/12/2026, Xavier : « Corrige tout, douteux compris »)
// Usage: node scripts/correct-playlists-20261220.mjs <saved.json> <out-saved.json> <rapport.json>
// Règles: catégories respectées, français chanté, décennies, films/Disney FR réponses titres,
// tubes familiaux, aucun explicite, aucun titre sans extrait Deezer, duos complets,
// doublons entre playlists autorisés, jamais dans la même. Tailles et nombre inchangés.
import fs from 'fs';
const [inp,out,reportPath]=process.argv.slice(2); if(!inp||!out||!reportPath){console.error('args');process.exit(1)}
const saved=JSON.parse(fs.readFileSync(inp,'utf8'));
const slug=p=>p.categoryId?.split(':')[1];
// Garde-fou : ce script historique ne connaît que les 6 catégories hors
// Noël. Une playlist Noël ou à classer fait échouer sans rien écrire,
// au lieu d'être rangée par défaut ou de planter en cours de route.
const KNOWN=new Set(['tubes-ultra-connus','annees-80','annees-90','annees-2000','chanson-francaise','films-disney-generiques']);
const unknown=Object.values(saved).filter(p=>!KNOWN.has(slug(p)));
if(unknown.length){console.error('ÉCHEC (rien écrit) : playlists hors périmètre (Noël ou à classer) :',unknown.map(p=>`${p.gameType} « ${p.title} »`).join(', '));process.exit(1)}
const dzid=q=>String(q.url||'').match(/track\/(\d+)/)?.[1];
const norm=s=>(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const T=(id,title,answer)=>({id:String(id),title,answer,url:`https://www.deezer.com/track/${id}`});

// Retraits par catégorie (erreurs, douteux, explicites/familial, mauvaises versions, doublons d'id inférieur)
const REMOVE={
'chanson-francaise':[88902741,3138729,952788,15528008,15218949,906625,136710424,1184425,10434104,2525863,370304431,71608366,414838122,2652972922,133165774,2191140397,7313318,354918041,870853,506372122,142796992,101764813,355709931,1849978827,73693857,16485670,2554633,2170507,3869281561,1973450577,1124793,7046191,551995],
'annees-80':[13654097,68513610,532349,290383,3135726,678336,4603408,374283061,14408104,72547200,15728911,84885581,7045688,2514681,912486],
'annees-90':[138547415,3134134,1584589772,109843288,600876,3135367,3135425091,4762933,1182159,13791930],
'annees-2000':[138545995,37027991,482986842,3579685431,4348981142,360301951,2661514912,2801558052,804009232,595453812,38892081,97642096,418649372,1564465082,3663852612,1457025872,2176852,1674114577,506372122,3165861441,3498720101,576851222,3437034,1905751117,623698142],
'films-disney-generiques':[6493927,76278127,1344787132,540165792,1109731,1579904,3051552221,457299922,3852364121,1932780137,885588282,3123626,13621768,65809303,72787774,75574195,1080232,9826250,969252,115337716,4289170,14552280,1574938792],
'tubes-ultra-connus':[90533119,6461440,628266,138547415,2743578151,408868832,767332792,3805972762,3118334,3773396,3107455,1155001,6172807,74062292,136408134,606908,92719900,518458172,97098410,81670594,16576218,308801,16978466,38892111,95732224,38892121,84363861,578513112,136864432,595453812,71844509,106095102,414838122,1584416372,881064152,529239981,4832314,2266742737,75574195,71265201,5406699,70403437,576851242,98356862,1976903157,2525537871,2642921822,2530801451,612486382,85986323,13693497,15489383,75070408,2169002587,1277771,78527795,1421635422,1184103,792709,79589204,3062788,561685,69879250,955654,793115,8086126,99095998,2862281,246522,60768660]
};
// Même chanson, version standard / extrait jouable
const REPLACE={
'chanson-francaise':{921886:T(515038092,'Aïcha','Khaled')},
'annees-80':{2230592:T(3485962161,'Libertine','Mylène Farmer'),540503442:T(538707842,'Sledgehammer','Peter Gabriel'),2598277:T(1989122397,'Sans contrefaçon','Mylène Farmer'),920062:T(906588,'All Night Long (All Night)','Lionel Richie'),61003564:T(59509511,'Smooth Criminal','Michael Jackson'),886349:T(1157007152,"L'Aziza",'Daniel Balavoine'),3120266:T(102271948,"What's Love Got to Do with It",'Tina Turner'),13129203:T(59509421,'Bad','Michael Jackson'),7303288:T(2958807,'Tainted Love','Soft Cell'),2525864:T(665714262,'Every Breath You Take','The Police'),3099820:T(6228668,'En rouge et noir','Jeanne Mas'),723887:T(664507,'Like a Prayer','Madonna'),1574199:T(925802,'With or Without You','U2'),1080514672:T(309174,'Lambada','Kaoma'),3296957:T(5151905,'Mistral gagnant','Renaud'),3099813:T(5523055,'Toute première fois','Jeanne Mas'),407110922:T(538660022,"Livin' on a Prayer",'Bon Jovi'),88845911:T(88845725,'Everybody Wants to Rule the World','Tears for Fears'),3152791:T(3090499,'Karma Chameleon','Culture Club'),13654079:T(1157018092,'Mon fils ma bataille','Daniel Balavoine'),518458172:T(518457332,"Sweet Child O' Mine","Guns N' Roses"),2838140:T(3555236,'Partenaire particulier','Partenaire Particulier'),1027161:T(1869378017,"Don't Stop Believin'",'Journey')},
'annees-90':{1461774052:T(1768115937,'Saturday Night','Whigfield'),2397026:T(3366332,'Ice Ice Baby','Vanilla Ice'),1285010252:T(663019002,'Killing Me Softly','Fugees'),2070235757:T(70631608,"I Don't Want to Miss a Thing",'Aerosmith'),13190016:T(3670386372,'Children','Robert Miles'),1102129952:T(3311893681,'Bailando','Loona'),89629797:T(89629717,'Blue (Da Ba Dee)','Eiffel 65'),3786149242:T(3801648492,'What Is Love','Haddaway'),921886:T(515038092,'Aïcha','Khaled'),1802291377:T(1802244917,'Better Off Alone','Alice Deejay')},
'annees-2000':{},
'films-disney-generiques':{84363857:T(84363853,'Partir là-bas','La Petite Sirène'),426623672:T(81670602,"Ulysse 31 (générique d'ouverture)",'Ulysse 31'),74673799:T(193402301,'Episode IV - Main Title','Star Wars, épisode IV : Un nouvel espoir'),518473892:T(518486042,'Raiders March','Les Aventuriers de l\'arche perdue'),647236052:T(117729426,'Main Title','Game of Thrones'),680013372:T(13805986,'Big Bang Theory Theme','The Big Bang Theory'),95732224:T(8134110,'Les Chevaliers du Zodiaque','Les Chevaliers du Zodiaque'),95460130:T(8134111,'Bioman','Bioman'),107566476:T(963098,'Eye of the Tiger','Rocky III'),576431:T(963098,'Eye of the Tiger','Rocky III'),101973867:T(3098301,'It Must Have Been Love','Pretty Woman'),102868692:T(730428,'Kiss from a Rose','Batman Forever'),682627302:T(668944952,'Je suis ton meilleur ami','Aladdin')},
'tubes-ultra-connus':{76278129:T(84363781,'Histoire éternelle','La Belle et la Bête'),12276222:T(126844977,'Disco Inferno','The Trammps'),89077555:T(550269982,'Shake It Off','Taylor Swift'),705770:T(3819736,'La Bamba','Los Lobos'),139876103:T(1582022,'Bambino','Dalida'),1147973062:T(1147973052,'Les mots','Mylène Farmer & Seal'),1068786:T(1768222537,'One Love / People Get Ready','Bob Marley & The Wailers'),126848613:T(116348632,'Hey Jude','The Beatles'),1564194:T(4006595,'Johnny B. Goode','Chuck Berry'),394338442:T(701326562,'Happy','Pharrell Williams')}
};
// Nouveaux titres vérifiés (enrichissement du réservoir propre existant)
const NEW={
'chanson-francaise':[[730187022,'Envole-moi','Jean-Jacques Goldman'],[596760,"Il suffira d'un signe",'Jean-Jacques Goldman'],[14113667,"Que je t'aime",'Johnny Hallyday'],[2254111,'Gabrielle','Johnny Hallyday'],[1086370,"La maladie d'amour",'Michel Sardou'],[46300831,'Il jouait du piano debout','France Gall'],[886347,'Tous les cris les S.O.S.','Daniel Balavoine'],[870090,"J'ai demandé à la lune",'Indochine'],[551991,'Petite Marie','Francis Cabrel'],[3156614,'Non, je ne regrette rien','Édith Piaf'],[561683,"L'été indien",'Joe Dassin'],[743689,'Cette année-là','Claude François'],[540006,"Le temps de l'amour",'Françoise Hardy'],[2425807,'Désenchantée','Mylène Farmer'],[65220769,'On ira','ZAZ'],[612486382,"Je m'en vais",'Vianney'],[98356864,'Andalouse','Kendji Girac'],[74427068,'Tourner dans le vide','Indila'],[983377,'Ma liberté de penser','Florent Pagny'],[600886,'Place des grands hommes','Patrick Bruel'],[13163980,"Pour que tu m'aimes encore",'Céline Dion'],[3123626,'La mer','Charles Trenet'],[1117125,'On ira tous au paradis','Michel Polnareff'],[100936224,'Les corons','Pierre Bachelet']],
'annees-80':[[59509481,'Man in the Mirror','Michael Jackson'],[72194073,'Time After Time','Cyndi Lauper'],[911317852,'Holding Out for a Hero','Bonnie Tyler'],[1079628,'Rosanna','Toto'],[4092335471,'Radio Ga Ga','Queen'],[2502160,'Super Trouper','ABBA'],[95873824,'Celebration','Kool & The Gang'],[3310512,'West End Girls','Pet Shop Boys'],[85561690,'A Little Respect','Erasure'],[698274,'Forever Young','Alphaville'],[107768560,'Say Say Say','Paul McCartney & Michael Jackson'],[814723752,'Islands in the Stream','Kenny Rogers & Dolly Parton'],[2891799832,'Kids in America','Kim Wilde'],[610231,'Walk Like an Egyptian','The Bangles'],[1025659,'Uptown Girl','Billy Joel'],[7617273,'True','Spandau Ballet'],[46307001,'Résiste','France Gall'],[355774881,'Marcia Baïla','Les Rita Mitsouko'],[7120485,'Comme toi','Jean-Jacques Goldman'],[3256033,'Cendrillon','Téléphone']],
'annees-90':[[1421656902,'Bouge de là','MC Solaar'],[881064152,'Simple et funky','Alliance Ethnik'],[982917,'Un homme heureux','William Sheller'],[1082083,'Le pouvoir des fleurs','Laurent Voulzy'],[811201102,"Parce que c'est toi",'Axelle Red'],[13163988,"J'irai où tu iras",'Céline Dion & Jean-Jacques Goldman'],[983258,'Léa','Louise Attaque'],[1984838427,'Nothing Compares 2 U',"Sinéad O'Connor"],[136331382,'Enjoy the Silence','Depeche Mode'],[10392088,"Freedom! '90",'George Michael'],[530979521,'Shape of My Heart','Sting'],[121921372,'Everybody Hurts','R.E.M.'],[44134601,'Girls & Boys','Blur'],[1176442,'Ode to My Family','The Cranberries'],[13693499,'Come as You Are','Nirvana'],[15593563,'Remember the Time','Michael Jackson'],[775674,'Take a Bow','Madonna'],[1013792,'Fantasy','Mariah Carey'],[74225636,'The Rhythm of the Night','Corona'],[134706074,'No Limit','2 Unlimited'],[3129772,'Da Funk','Daft Punk'],[4274199,'Quit Playing Games (With My Heart)','Backstreet Boys'],[3134155,'Spice Up Your Life','Spice Girls'],[805875,'Never Ever','All Saints'],[72205519,'María','Ricky Martin'],[786748,'Strong Enough','Cher']],
'annees-2000':[[701326562,'Happy','Pharrell Williams'],[132635814,"Can't Stop the Feeling!",'Justin Timberlake'],[62724007,'Treasure','Bruno Mars'],[7216935,'Just the Way You Are','Bruno Mars'],[2686140,"I'm Yours",'Jason Mraz'],[83841464,'Riptide','Vance Joy'],[63034985,'Pompeii','Bastille'],[528330501,'Thunder','Imagine Dragons'],[78129603,'A Sky Full of Stars','Coldplay'],[14299589,'Paradise','Coldplay'],[100052824,'Sugar','Maroon 5'],[142986200,'Castle on the Hill','Ed Sheeran'],[1174603032,'Set Fire to the Rain','Adele'],[1522223672,'Easy on Me','Adele'],[2485108,'Halo','Beyoncé'],[60978718,'Diamonds','Rihanna'],[1124841652,"Don't Start Now",'Dua Lipa'],[871665072,'Love Story','Taylor Swift'],[17135108,'Teenage Dream','Katy Perry'],[99625792,'Chandelier','Sia'],[115671688,'Cheap Thrills','Sia'],[70266758,'Hey Brother','Avicii'],[90632837,'The Nights','Avicii'],[113418500,'Stitches','Shawn Mendes'],[16667911,'What Makes You Beautiful','One Direction'],[70403437,'Royals','Lorde'],[83389202,'Moves Like Jagger','Maroon 5 & Christina Aguilera'],[62847142,'Titanium','David Guetta & Sia'],[482990352,'One Kiss','Calvin Harris & Dua Lipa'],[73982869,'Rather Be','Clean Bandit & Jess Glynne'],[74427068,'Tourner dans le vide','Indila'],[1616905102,'Ta fête','Stromae'],[98356864,'Andalouse','Kendji Girac'],[91018661,'Jour 1','Louane'],[615570352,'La grenade','Clara Luciani'],[4184553182,'À nos souvenirs','Trois Cafés Gourmands'],[422283402,'Dommage','Bigflo & Oli'],[1049098302,'Beau-papa','Vianney'],[469896122,'La même','GIMS & Vianney'],[715881662,'Ça va ça vient','Vitaa & Slimane']],
'films-disney-generiques':[[84363859,'Pauvres âmes infortunées','La Petite Sirène'],[72427140,'Je voudrais un bonhomme de neige','La Reine des neiges'],[72427145,'En été','La Reine des neiges'],[84363769,'Gaston','La Belle et la Bête'],[668944922,'Je vole','Aladdin'],[714305812,'Tendre rêve','Cendrillon'],[5167605,'Le Festin','Ratatouille'],[430264232,'Un Poco Loco','Coco'],[1550795082,'La famille Madrigal','Encanto : La fantastique famille Madrigal'],[118993056,'Try Everything','Zootopie'],[128948754,'Life Is a Highway','Cars'],[1565010,'All Star','Shrek'],[87964283,'Immortals','Les Nouveaux Héros'],[3099838,'Beyond the Sea','Le Monde de Nemo'],[1412033722,"La valse d'Amélie","Le Fabuleux Destin d'Amélie Poulain"],[2170355777,'Vois sur ton chemin','Les Choristes'],[78033230,'Oh, Pretty Woman','Pretty Woman'],[540168502,'Maniac','Flashdance'],[427219182,'Night Fever','La Fièvre du samedi soir'],[781563032,'Grease','Grease'],[1578993,'Dancing Queen','Mamma Mia !'],[98284286,'Johnny B. Goode','Retour vers le futur'],[3055975,'Now We Are Free','Gladiator'],[23712561,'Una mattina','Intouchables'],[1744602287,'Denver le dernier dinosaure','Denver, le dernier dinosaure'],[391122162,"Les Maîtres de l'univers","Les Maîtres de l'univers"],[371070281,"L'Agence tous risques","L'Agence tous risques"],[727411222,"Pat' Patrouille Générique","Pat' Patrouille"],[2545518511,'Le générique de Bluey','Bluey'],[617551662,'Un monde sans danger','Code Lyoko'],[108479560,'Voici venir les Barbapapa','Barbapapa'],[3507373791,'Doctor Who Theme (TV Version)','Doctor Who'],[3910006,'Materia Primoris: The X-Files Theme','X-Files : Aux frontières du réel']],
'tubes-ultra-connus':[[882920,'Les lacs du Connemara','Michel Sardou'],[886349,"L'Aziza",'Daniel Balavoine'],[870090,"J'ai demandé à la lune",'Indochine'],[983238,"J't'emmène au vent",'Louise Attaque'],[5151905,'Mistral gagnant','Renaud'],[540002,'Tous les garçons et les filles','Françoise Hardy'],[3156607,'Milord','Édith Piaf'],[561690,'Siffler sur la colline','Joe Dassin'],[2425807,'Désenchantée','Mylène Farmer'],[80921604,"Je t'aime",'Lara Fabian'],[789203172,"S.O.S. d'un terrien en détresse",'Daniel Balavoine'],[3105622,'Ma préférence','Julien Clerc'],[3132726,'Foule sentimentale','Alain Souchon'],[931797,"Quand on n'a que l'amour",'Jacques Brel'],[46251471,"Ella, elle l'a",'France Gall'],[14113667,"Que je t'aime",'Johnny Hallyday'],[546875572,'Balance ton quoi','Angèle'],[136806228,'Les yeux de la mama','Kendji Girac'],[431338152,'1er Gaou','Magic System'],[71608366,'Me gustas tú','Manu Chao'],[1421656882,'Caroline','MC Solaar'],[65220769,'On ira','Zaz'],[884041,'Gimme! Gimme! Gimme!','ABBA'],[4092324041,'Another One Bites the Dust','Queen'],[4763165,'Beat It','Michael Jackson'],[664507,'Like a Prayer','Madonna'],[880181,'Your Song','Elton John'],[1171163,"I'm Still Standing",'Elton John'],[78129603,'A Sky Full of Stars','Coldplay'],[142986206,'Perfect','Ed Sheeran'],[71645431,'Roar','Katy Perry'],[13704591,"Livin' la Vida Loca",'Ricky Martin'],[62847142,'Titanium','David Guetta & Sia'],[70266756,'Wake Me Up','Avicii & Aloe Blacc'],[73982869,'Rather Be','Clean Bandit & Jess Glynne'],[2686140,"I'm Yours",'Jason Mraz'],[70079770,'All of Me','John Legend'],[71220746,'Budapest','George Ezra'],[140295501,'Faded','Alan Walker'],[16667911,'What Makes You Beautiful','One Direction'],[551383,"Can't Help Falling in Love",'Elvis Presley'],[136710424,'Stand by Me','Ben E. King'],[95873824,'Celebration','Kool & The Gang'],[846327,'We Are Family','Sister Sledge'],[561836,'Sweet Dreams (Are Made of This)','Eurythmics'],[2525864,'Every Breath You Take','The Police'],[63480987,'Dreams','Fleetwood Mac'],[3142379,'The Best','Tina Turner'],[608748,'Eternal Flame','The Bangles'],[16670786,'Call Me Maybe','Carly Rae Jepsen'],[94676692,'All That She Wants','Ace of Base'],[3785942552,'Rhythm Is a Dancer','Snap!'],[60726278,'Gangnam Style','PSY'],[84363855,"Sous l'océan",'La Petite Sirène'],[85268734,'Comme un homme','Mulan'],[1550795112,'Ne parlons pas de Bruno','Encanto : La fantastique famille Madrigal']]
};
// Réponses complètes / harmonisations par catégorie:id
const ANSWER={
'chanson-francaise':{226730:'Patrick Fiori, Garou et Daniel Lavoie',730166752:'Jean-Jacques Goldman & Michael Jones',1094348762:'Vitaa & Slimane',2275879:'Bernard Lavilliers & Nicoletta',3786034662:'Michel Fugain & Le Big Bazar',3129926:'Édith Piaf',4350416482:'Daniel Lévi'},
'annees-80':{582157:'Jean-Jacques Goldman & Sirima',4091932171:'Queen & David Bowie',730166752:'Jean-Jacques Goldman & Michael Jones'},
'annees-90':{881064042:'Alliance Ethnik feat. Vinia Mojica',1584416372:'Coolio feat. L.V.',662355:'Brandy & Monica',955752:'Menelik feat. Imane D.'},
'annees-2000':{447098092:'Camila Cabello & Young Thug',3050380851:'ROSÉ & Bruno Mars',13783449:'Usher & Lil Jon & Ludacris',561856742:'Lady Gaga & Bradley Cooper',925106:'Rihanna & Jay-Z',614689:'Kyo & Sita',1094348762:'Vitaa & Slimane',734508732:"Lady Gaga & Colby O'Donis",66609426:'Daft Punk & Pharrell Williams & Nile Rodgers',3389132901:'Shakira & Wyclef Jean',991348192:'Grand Corps Malade & Camille Lellouche',1873297197:'Rema & Selena Gomez',106095102:'GIMS & Niska',765849012:'Enrique Iglesias & Descemer Bueno & Gente de Zona',698905582:'Shawn Mendes & Camila Cabello',92734438:'Mark Ronson & Bruno Mars',5104476:'Damien Sargue, Cyril Niccolaï & John Eyzen',132629130:'Calogero & Passi',77698470:'Magic System & Ahmed Chawki',7600267:'Don Omar & Lucenzo',2947516331:'Lady Gaga & Bruno Mars',609244:'Beyoncé & Jay-Z'},
'films-disney-generiques':{},
'tubes-ultra-connus':{623698142:'Luis Fonsi & Daddy Yankee',765849012:'Enrique Iglesias & Descemer Bueno & Gente de Zona',584133162:'Rihanna & Jay-Z',1080514672:'Kaoma & Loalwa',77698470:'Magic System & Ahmed Chawki',6121149:'Shakira & Freshlyground',89779813:'Mark Ronson & Bruno Mars',13130823:'Shakira & Wyclef Jean',66609426:'Daft Punk & Pharrell Williams & Nile Rodgers',609244:'Beyoncé & Jay-Z',27533081:'Earth, Wind & Fire & The Emotions'}
};
const TITLE_FIX={'goldeneye':'GoldenEye','the power of love':'The Power of Love','je suis ton ami':'Je suis ton ami',"les mysterieuses cites d'or":"Les Mystérieuses Cités d'or",'les chevaliers du zodiaque':'Les Chevaliers du Zodiaque','liberee delivree':'Libérée, délivrée','city of stars':'City of Stars',"c'est la fete":"C'est la fête","l'air du vent":"L'air du vent",'au pays de candy':'Au pays de Candy','a thousand years':'A Thousand Years','men in black':'Men in Black',"you're the one that i want":"You're the One That I Want",'le bon la brute et le truand':'Le Bon, la Brute et le Truand','generique de goldorak':'Goldorak','generique de capitaine flam':'La chevauchée du Capitaine Flam',"generique d'albator":"Albator, le corsaire de l'espace",'generique hymne a la vie':'Hymne à la vie','main title theme':'The Simpsons Theme',"flashdance what a feeling":'Flashdance... What a Feeling',"writing's on the wall":"Writing's on the Wall",'live and let die':'Live and Let Die','another day of sun':'Another Day of Sun','rewrite the stars':'Rewrite the Stars','chi mai':'Chi Mai','tombé pour elle':'Tombé pour elle'};
const ANSWER_FIX={'sos fantomes':'S.O.S. Fantômes','le roi lion':'Le Roi Lion','rocky 3':'Rocky III','mission impossible':'Mission : Impossible','la casa de papel':'La Casa de Papel','encanto':'Encanto : La fantastique famille Madrigal','vaiana':'Vaiana : La légende du bout du monde','pocahontas':'Pocahontas : Une légende indienne','moulin rouge':'Moulin Rouge !','fast and furious 7':'Fast & Furious 7','albator':"Albator, le corsaire de l'espace",'edith piaf':'Édith Piaf','daniel levi':'Daniel Lévi','maitre gims':'GIMS','outkast':'OutKast'};

async function meta(id){for(let a=0;a<4;a++){try{const r=await fetch(`https://api.deezer.com/track/${id}`);const d=await r.json();if(d&&!d.error)return d}catch{}await new Promise(r=>setTimeout(r,700*(a+1)))}return null}
const allIds=new Set();
for(const p of Object.values(saved))for(const q of p.questions||[])allIds.add(dzid(q));
for(const c of Object.values(REPLACE))for(const t of Object.values(c))allIds.add(t.id);
for(const c of Object.values(NEW))for(const [id] of c)allIds.add(String(id));
const metas=new Map();const ids=[...allIds].filter(Boolean);
for(let i=0;i<ids.length;i+=12){const batch=ids.slice(i,i+12);const ds=await Promise.all(batch.map(meta));batch.forEach((id,j)=>metas.set(id,ds[j]));if(i%240===0)console.log('Deezer',i,'/',ids.length)}
const clean=id=>{const d=metas.get(String(id));return !!(d&&d.preview&&!d.explicit_lyrics)};
const report={before:{},after:{},removed:{},replacedSameTitle:{},answerFixes:0,titleFixes:0,explicitRemoved:0,noPreviewRemoved:0,unverifiable:[]};
for(const id of ids)if(!metas.get(id))report.unverifiable.push(id);
// Réservoirs propres: existants conservés + nouveaux vérifiés
const pools={};
for(const cat of Object.keys(REMOVE)){
 const map=new Map();
 for(const p of Object.values(saved)){if(slug(p)!==cat)continue;for(const q of p.questions){const id=dzid(q);if(REMOVE[cat].map(String).includes(id)||REPLACE[cat][id]||!clean(id))continue;const ans=ANSWER[cat][id]||ANSWER_FIX[norm(q.choices[q.answer])]||q.choices[q.answer];const title=TITLE_FIX[norm(q.title)]||q.title;if(!map.has(id))map.set(id,T(id,title,ans))}}
 for(const [id,title,ans] of NEW[cat])if(clean(id))map.set(String(id),T(id,title,ans));
 pools[cat]=[...map.values()];console.log('pool',cat,pools[cat].length);
}
const usage={};for(const cat of Object.keys(pools)){usage[cat]=new Map(pools[cat].map(t=>[t.id,0]))}
function hash(s){let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
for(const p of Object.values(saved)){
 const cat=slug(p);report.before[cat]=(report.before[cat]||0)+p.questions.length;
 const seen=new Set();const outQ=[];
 for(const q0 of p.questions){
  let q={...q0,choices:[...q0.choices]};let id=dzid(q);
  if(REPLACE[cat][id]){const t=REPLACE[cat][id];q.url=t.url;q.title=t.title;q.choices[q.answer]=t.answer;id=t.id;report.replacedSameTitle[cat]=(report.replacedSameTitle[cat]||0)+1}
  const d=metas.get(id);
  const bad=REMOVE[cat].map(String).includes(id)||!clean(id)||seen.has(id);
  if(d&&d.explicit_lyrics&&!REMOVE[cat].map(String).includes(id))report.explicitRemoved++;
  if(d&&!d.preview&&!REMOVE[cat].map(String).includes(id))report.noPreviewRemoved++;
  if(bad){
   report.removed[cat]=(report.removed[cat]||0)+1;
   const candidates=pools[cat].filter(t=>!seen.has(t.id));
   candidates.sort((a,b)=>(usage[cat].get(a.id)-usage[cat].get(b.id))||(hash(p.id+q0.title+a.id)-hash(p.id+q0.title+b.id)));
   const t=candidates[0];if(!t)throw new Error('pool vide '+cat+' '+p.id);
   q.url=t.url;q.title=t.title;q.choices[q.answer]=t.answer;id=t.id;
  }
  // harmonisations
  const tf=TITLE_FIX[norm(q.title)];if(tf&&tf!==q.title){q.title=tf;report.titleFixes++}
  const af=ANSWER[cat][id]||ANSWER_FIX[norm(q.choices[q.answer])];
  if(af&&af!==q.choices[q.answer]){q.choices[q.answer]=af;report.answerFixes++}
  // choix: 4 uniques, réponse présente une fois
  const ans=q.choices[q.answer];let wrong=q.choices.filter((c,i)=>i!==q.answer&&norm(c)!==norm(ans));
  wrong=[...new Map(wrong.map(c=>[norm(c),c])).values()];
  const answerPool=[...new Set(pools[cat].map(t=>t.answer))].filter(a=>norm(a)!==norm(ans)&&!wrong.some(w=>norm(w)===norm(a)));
  answerPool.sort((a,b)=>hash(p.id+q.title+a)-hash(p.id+q.title+b));
  while(wrong.length<3)wrong.push(answerPool[wrong.length]);
  q.choices=[...wrong.slice(0,3)];q.choices.splice(q.answer,0,ans);
  seen.add(id);usage[cat].set(id,(usage[cat].get(id)||0)+1);outQ.push(q);
 }
 p.questions=outQ;p.count=outQ.length;p.verified=outQ.length;p.updatedAt=Date.now();
 report.after[cat]=(report.after[cat]||0)+outQ.length;
}
// Harmonisation finale: un même id dans une catégorie = un seul titre/réponse
for(const cat of Object.keys(REMOVE)){
 const groups=new Map();
 for(const p of Object.values(saved)){if(slug(p)!==cat)continue;for(const q of p.questions){const id=dzid(q);if(!groups.has(id))groups.set(id,new Map());const k=q.title+'\u0000'+q.choices[q.answer];groups.get(id).set(k,(groups.get(id).get(k)||0)+1)}}
 const canon=new Map();for(const [id,m] of groups){const [k]=[...m.entries()].sort((a,b)=>b[1]-a[1])[0];const [title,ans]=k.split('\u0000');canon.set(id,{title,ans})}
 for(const p of Object.values(saved)){if(slug(p)!==cat)continue;for(const q of p.questions){const c=canon.get(dzid(q));q.title=c.title;const old=q.choices[q.answer];q.choices[q.answer]=c.ans;
   let wrong=q.choices.filter((x,i)=>i!==q.answer&&norm(x)!==norm(c.ans));wrong=[...new Map(wrong.map(x=>[norm(x),x])).values()];
   const ap=[...new Set(pools[cat].map(t=>t.answer))].filter(a=>norm(a)!==norm(c.ans)&&!wrong.some(w=>norm(w)===norm(a))).sort((a,b)=>hash(p.id+q.title+a)-hash(p.id+q.title+b));
   while(wrong.length<3)wrong.push(ap[wrong.length]);q.choices=[...wrong.slice(0,3)];q.choices.splice(q.answer,0,c.ans)}}
}
// Audit final
report.playlists=Object.keys(saved).length;report.total=Object.values(saved).reduce((a,p)=>a+p.questions.length,0);
report.finalNoPreview=0;report.finalExplicit=0;report.internalDuplicates=0;report.uniqueByCategory={};
for(const p of Object.values(saved)){const cat=slug(p);const seen=new Set();report.uniqueByCategory[cat]=report.uniqueByCategory[cat]||new Set();
 for(const q of p.questions){const id=dzid(q);report.uniqueByCategory[cat].add(id);if(seen.has(id))report.internalDuplicates++;seen.add(id);const d=metas.get(id);if(!d||!d.preview)report.finalNoPreview++;if(d&&d.explicit_lyrics)report.finalExplicit++}}
for(const c of Object.keys(report.uniqueByCategory))report.uniqueByCategory[c]=report.uniqueByCategory[c].size;
fs.writeFileSync(out,JSON.stringify(saved,null,2));fs.writeFileSync(reportPath,JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
