import type { Objective, SubjectBank } from './types.ts';

// One shared passage followed by five items. Keep each stimulus with its question in drills.
function items(topic: string, source: string, passage = ''): Objective[] {
  return source
    .trim()
    .split('\n')
    .map((line) => {
      const [prompt, ...choices] = line.trim().split('|');
      if (choices.length !== 5) throw Error('Invalid practice item: ' + prompt);
      return [topic, passage ? passage + '\n\n' + prompt : prompt, ...choices] as Objective;
    });
}
const listen = 'Compréhension orale';
const read = 'Compréhension écrite';
const french: SubjectBank = {
  subject: 'French',
  minutes: 60,
  objective: [
    ...items(
      listen,
      `
Quel jour aura lieu la visite ?|Samedi|Jeudi|Dimanche|Lundi|Le rendez-vous est samedi matin.
Quelle ville vont-ils visiter ?|Elmina|Kumasi|Accra|Tamale|La classe part pour Elmina.
À quelle heure faut-il arriver ?|Sept heures|Huit heures|Six heures|Midi|Arrivez à sept heures, avant le départ.
Que faut-il apporter pour boire ?|De l’eau|Du lait|Du café|Du jus|Chaque élève doit apporter de l’eau.
Qui attend devant la bibliothèque ?|Le professeur|Le chauffeur|Le directeur|Le guide|Le professeur y attend les élèves.`,
      'Samedi matin, notre classe va visiter Elmina. Le car partira à huit heures précises. Arrivez à sept heures avec un petit sac, un cahier et de l’eau. Le professeur vous attendra devant la bibliothèque de l’école. Nous rentrerons avant la nuit.',
    ),
    ...items(
      listen,
      `
Qui appelle ?|Fatou|Aminata|La vendeuse|Le médecin|Fatou se présente au début.
Où est Fatou ?|Au marché|À la maison|À la gare|À l’école|Elle dit être au marché.
Avec qui est-elle ?|Sa mère|Son père|Son frère|Son amie|Elle accompagne sa mère.
Pourquoi rentre-t-elle tard ?|Il pleut|Le bus est en panne|Elle est malade|Elle joue|La forte pluie retarde le retour.
Que demande Fatou ?|De fermer les fenêtres|De laver les assiettes|De couper les tomates|De préparer le riz|Elle demande de fermer les fenêtres.`,
      'Bonjour Aminata, c’est Fatou. Je suis encore au marché avec maman. Nous avons acheté du riz et des tomates pour ce soir. Il pleut très fort, alors nous allons rentrer un peu tard. Peux-tu fermer les fenêtres de la maison, s’il te plaît ?',
    ),
    ...items(
      listen,
      `
Quel sport pratique le club ?|Le football|Le tennis|La natation|Le basket|Le message vient du club de football.
Quel jour est prévu pour le match ?|Mercredi|Mardi|Vendredi|Dimanche|Le match est prévu mercredi.
Pourquoi change-t-on de terrain ?|Le terrain habituel est fermé|Il est trop petit|Il fait nuit|Il est trop loin|Le terrain de l’école est fermé.
De quelle couleur est le maillot ?|Bleu|Vert|Noir|Blanc|Il faut porter le maillot bleu.
Où les joueurs se retrouvent-ils ?|Devant la poste|À la mairie|À la banque|Au restaurant|Le rendez-vous est devant la poste.`,
      'Attention, les membres du club de football ! Mercredi, notre match aura lieu au stade municipal, car le terrain de l’école est fermé. Portez votre maillot bleu et vos chaussures de sport. On se retrouve devant la poste à quinze heures pour partir ensemble.',
    ),
    ...items(
      listen,
      `
Qui parle ?|Un libraire|Un boulanger|Un chauffeur|Un élève|Le responsable de la librairie parle.
Quel livre est arrivé ?|Un dictionnaire|Un roman|Un atlas|Une bande dessinée|La commande est un dictionnaire.
Combien coûte le livre ?|Soixante cedis|Seize cedis|Six cedis|Cinquante cedis|Le prix annoncé est soixante cedis.
Quand la boutique ferme-t-elle le vendredi ?|À dix-huit heures|À midi|À huit heures|À vingt heures|Le vendredi, elle ferme à dix-huit heures.
Que doit montrer la cliente ?|Son reçu|Son cahier|Sa photo|Sa carte scolaire|Le libraire demande le reçu.`,
      'Bonjour Madame, ici le responsable de la librairie du centre. Votre dictionnaire de français est arrivé ce matin. Il coûte soixante cedis. Vous pouvez passer vendredi avant la fermeture à dix-huit heures. N’oubliez pas de montrer votre reçu à mon collègue à la caisse.',
    ),
    ...items(
      read,
      `
Où se trouve le jardin ?|Derrière les salles de classe|Près du marché|Sous le pont|Devant la gare|La première phrase situe le jardin.
Quand les élèves travaillent-ils au jardin ?|Le mardi|Le samedi|Le mercredi|Le lundi|Ils y travaillent chaque mardi.
Quel problème ont-ils rencontré ?|Le manque d’eau|Le manque de terre|Les oiseaux|La neige|Il ne pleuvait pas et les plantes séchaient.
Comment recueillent-ils l’eau ?|Dans deux grands récipients|Avec des bouteilles en verre|Dans un lac|Dans un puits|Deux grands récipients recueillent la pluie.
Qui reçoit les légumes ?|La cantine|Le directeur seul|Les voisins|Les commerçants|La récolte est destinée à la cantine.`,
      'Notre école possède un petit jardin derrière les salles de classe. Chaque mardi, après le dernier cours, les élèves cultivent des légumes. Au début, il ne pleuvait pas et les plantes séchaient. Avec notre professeur, nous avons installé deux grands récipients pour recueillir la pluie. Aujourd’hui, les plantes poussent bien. Nous donnons tous nos légumes à la cantine pour le repas des élèves.',
    ),
    ...items(
      read,
      `
Que fait Kofi après les cours ?|Il aide sa tante|Il va au stade|Il nage|Il prend le train|Il travaille avec sa tante.
Quel est le métier de sa tante ?|Couturière|Coiffeuse|Infirmière|Avocate|Elle fabrique des vêtements.
Quel travail Kofi fait-il déjà ?|Il range les tissus|Il dessine des maisons|Il répare les machines|Il vend des chaussures|Il range les tissus par couleur.
Pour qui a-t-il fait un sac ?|Sa sœur|Sa tante|Sa mère|Son amie|Le sac est un cadeau pour sa sœur.
Quel est son projet ?|Ouvrir un atelier|Vendre des fruits|Construire un stade|Devenir médecin|Il veut avoir son propre atelier.`,
      'Après les cours, Kofi aide sa tante dans sa boutique. Elle est couturière et fabrique des vêtements pour les familles du quartier. Kofi range les tissus par couleur et observe sa tante quand elle travaille. La semaine dernière, il a fabriqué un joli sac pour sa sœur avec des morceaux de tissu. Plus tard, il aimerait ouvrir son propre atelier dans la ville.',
    ),
    ...items(
      'Vocabulaire',
      `
Pour écrire au tableau noir, je prends …|une craie|une cuillère|une chaussure|une tomate|On écrit à la craie sur un tableau noir.
J’ai mal aux dents. Je consulte …|le dentiste|le maçon|le facteur|le mécanicien|Le dentiste soigne les dents.
Le contraire de « tôt » est …|tard|vite|hier|loin|Tard et tôt indiquent des moments opposés.
La sœur de ma mère est …|ma tante|ma fille|ma nièce|ma cousine|Une tante peut être la sœur de sa mère.
Pour prendre le train, on va …|à la gare|à la piscine|au théâtre|au zoo|Le train s’arrête à la gare.
Il fait froid. Je mets …|un pull|une assiette|un cahier|un verre|Un pull est un vêtement chaud.
Je veux emprunter un roman. Je vais …|à la bibliothèque|au stade|au garage|à la plage|Une bibliothèque prête des livres.
Quelle saison apporte beaucoup de pluie ?|La saison des pluies|La saison sèche|La rentrée|Le week-end|La saison des pluies est la période pluvieuse.
Un client demande « Combien ça coûte ? ». Il cherche …|le prix|le nom|le poids|la couleur|Coûter indique le prix.
Quel mot désigne un fruit ?|La mangue|La chaise|La table|La robe|La mangue vient du manguier.`,
    ),
  ],
  written: [
    [
      'Présentation',
      'Présente-toi en cinq phrases. Donne ton âge, ta ville et deux loisirs. Utilise un prénom inventé.',
      6,
      '1 each for name, age, town and two activities. 1 for accurate sentence structure.',
    ],
    [
      'Invitation',
      'Invite ton ami à une fête. Indique le jour, le lieu, l’heure et une activité.',
      6,
      '1 each for invitation, day, place, time, activity and appropriate closing.',
    ],
    [
      'Récit',
      'Raconte une visite récente en six phrases au passé.',
      8,
      'Award 2 for context, 2 for sequence, 2 for past forms and 2 for vocabulary and spelling.',
    ],
    [
      'Dialogue',
      'Écris un dialogue au marché. Demande le prix de deux produits et termine la conversation.',
      6,
      'Greeting 1, two price questions 2, plausible replies 2, leave-taking 1.',
    ],
    [
      'Description',
      'Décris ta salle de classe et situe trois objets.',
      6,
      'Three objects 3, three accurate spatial expressions 3.',
    ],
    [
      'Conseils',
      'Donne trois conseils en français pour garder ton école propre.',
      6,
      'Each suggestion earns 1 for relevance and 1 for a clear, correct expression.',
    ],
  ],
};
const arabic: SubjectBank = {
  subject: 'Arabic',
  minutes: 45,
  objective: [
    ...items(
      'المفردات',
      `
ما ضد كلمة «كبير»؟|صغير|طويل|واسع|جميل|صغير is the opposite of large.
ما ضد كلمة «قريب»؟|بعيد|سريع|جديد|قليل|بعيد means far.
أين يشتري المريض الدواء عادة؟|في الصيدلية|في الملعب|في المطبخ|في المطار|A pharmacy supplies medicine.
أي كلمة تدل على يوم من أيام الأسبوع؟|الأحد|الشهر|السنة|الصباح|الأحد is Sunday.
نقرأ الكتب في …|المكتبة|المسبح|المخبز|المزرعة|A library holds books for reading.
من يعلم الطلاب في الفصل؟|المعلم|الصياد|السائق|الخباز|المعلم means teacher.
أي كلمة تدل على لون؟|أخضر|أكبر|أطول|أفضل|أخضر means green.
ما معنى «نافذة» بالإنجليزية؟|Window|Door|Roof|Wall|A window is نافذة.
ماذا نستعمل لمعرفة الوقت؟|الساعة|الملعقة|الحقيبة|الكرة|A clock tells time.
أي كلمة تدل على حيوان؟|أسد|نهر|شجرة|باب|أسد means lion.
ما جمع كتاب؟|كتب|كاتب|مكتب|كتابة|كُتُب is the broken plural.
ما مفرد أقلام؟|قلم|علم|قدم|ألم|قلم means one pen.
ما معنى «مطر» بالإنجليزية؟|Rain|Wind|Sky|Sun|مطر is rain.
يشرب العطشان …|الماء|الخبز|القلم|الكرسي|A thirsty person drinks water.
ماذا نقول لمن يقدم لنا هدية؟|شكرًا|تصبح على خير|إلى اللقاء|أين أنت؟|شكرًا expresses thanks.`,
    ),
    ...items(
      'القواعد',
      `
… بنتٌ مجتهدةٌ.|هذه|هذا|هؤلاء|هذان|بنت is feminine singular.
… ولدان في الفصل.|هذان|هذه|هذا|هؤلاء|ولدان is masculine dual in the nominative.
أنا … العربية كل يوم.|أدرس|يدرس|ندرس|يدرسون|The first person singular uses أ.
نحن … إلى المدرسة معًا.|نذهب|أذهب|يذهب|تذهبين|نحن requires the first person plural.
الأولاد … في الملعب الآن.|يلعبون|تلعبين|يلعبان|ألعب|The preceding plural masculine subject requires يلعبون.
البنت … رسالة أمس.|كتبتْ|كتبوا|كتبنا|كتبا|كتبتْ agrees with a feminine singular subject.
أنتِ … الدرس جيدًا.|تفهمين|يفهمون|أفهم|نفهم|أنتِ takes the feminine singular ending ين.
في الحقيبة مسطرة …|طويلة|طويل|طويلان|طويلون|An adjective agrees with feminine مسطرة.
ذهب أحمد … السوق.|إلى|على|بين|تحت|إلى introduces the destination.
… تسكن؟ أسكن في أكرا.|أين|متى|كم|لماذا|أين asks about a place.
… عمرك؟ عمري خمس عشرة سنة.|كم|من|أين|ماذا|كم asks about quantity.
قرأَ خالدٌ القصةَ. ما الفاعل؟|خالدٌ|القصةَ|قرأَ|القصةَ وخالدٌ|Khalid performs the action.
فتحت مريم الباب. ما المفعول به؟|الباب|مريم|فتحت|مريم والباب|The door receives the action.
كان الجو …|جميلًا|جميلٌ|جميلٍ|جميلان|The predicate of كان is accusative.
لم … الطالبُ أمس.|يَغِبْ|غابَ|يَغِيبُ|يَغِيبُونَ|لم requires the jussive form of يغيب.`,
    ),
    ...items(
      'القراءة',
      `
متى زارت سلمى السوق؟|يوم السبت|يوم الأحد|يوم الجمعة|يوم الثلاثاء|The visit was on Saturday.
مع من ذهبت سلمى؟|مع أمها|مع أبيها|مع أختها|مع صديقتها|She went with her mother.
ماذا اشترت الأم؟|الأرز|القلم|الكتاب|الحليب|Her mother bought rice.
كم برتقالة اشترت سلمى؟|خمسًا|ثلاثًا|اثنتين|عشرًا|خمس means five.
كيف عادتا إلى البيت؟|بالحافلة|بالقطار|بالطائرة|بالدراجة|The pair took the bus.`,
      'ذهبت سلمى مع أمها إلى السوق يوم السبت. اشترت الأم الأرز واشترت سلمى خمس برتقالات. ثم عادتا إلى البيت بالحافلة قبل الظهر.',
    ),
    ...items(
      'القراءة',
      `
أين يعيش يوسف؟|في قرية|في مدينة كبيرة|في جزيرة|في الصحراء|يوسف lives in a village.
ماذا يفعل يوسف في الصباح؟|يسقي الأشجار|يلعب الكرة|يقرأ صحيفة|ينام|He waters trees.
من يساعد يوسف؟|أخوه الصغير|جاره|صديقه|والده|His younger brother helps.
متى يذهب يوسف إلى المدرسة؟|بعد الفطور|قبل الفطور|في المساء|عند منتصف الليل|He goes after breakfast.
ما المادة التي يحبها يوسف؟|العلوم|التاريخ|الرياضيات|الفرنسية|العلوم means science.`,
      'يعيش يوسف في قرية صغيرة قرب النهر. يسقي الأشجار كل صباح ويساعده أخوه الصغير. بعد الفطور يذهب يوسف إلى المدرسة. يحب العلوم لأنه يتعلم الكثير عن النباتات.',
    ),
  ],
  written: [
    [
      'الترجمة',
      'Translate into Arabic. My sister studies Arabic. She reads a book every morning.',
      6,
      'تدرس أختي اللغة العربية. تقرأ كتابًا كل صباح. Award per sentence 1 for meaning, 1 for agreement and 1 for vocabulary. Accept equivalents.',
    ],
    [
      'الترجمة',
      'Translate into English. خرج التلاميذ من الفصل بعد الدرس ولعبوا في ساحة المدرسة.',
      4,
      'The pupils left the classroom after the lesson and played in the schoolyard. Award 1 each for who, departure, timing and play/location.',
    ],
    [
      'الإنشاء',
      'اكتب خمس جمل عن مدرستك.',
      10,
      'Five school-related sentences. Each earns 1 for meaning and 1 for structure.',
    ],
    [
      'القواعد',
      'حوّل الجملة إلى الجمع: الطالب يقرأ الدرس.',
      3,
      'الطلاب يقرؤون الدرس. Award 1 for noun, 1 for verb and 1 for preserving the object.',
    ],
    [
      'الرسالة',
      'اكتب رسالة قصيرة تدعو فيها صديقك إلى زيارة قريتك.',
      6,
      'Greeting 1, invitation 1, time 1, place 1, closing 1, language accuracy 1.',
    ],
    [
      'الإنشاء',
      'صف يومك من الصباح إلى المساء في ست جمل.',
      8,
      'Up to 6 for clear relevant sentences, 1 for chronological order and 1 for consistent verbs.',
    ],
  ],
};
const twi: SubjectBank = {
  subject: 'Ghanaian Language (Twi)',
  minutes: 50,
  objective: [
    ...items(
      'Amammerɛ',
      `
Ɔbarima a wɔwoo no Dwoada no, wɔfrɛ no sɛn?|Kwadwo|Kwame|Kofi|Yaw|Kwadwo is a male Monday day name.
Ɔbaa a wɔwoo no Benada no, wɔfrɛ no sɛn?|Abenaa|Akua|Yaa|Ama|Abenaa is a female Tuesday day name.
Da bɛn na wɔwoo Kwaku sɛ yɛhwɛ ne kradin a?|Wukuada|Dwoada|Fida|Kwasiada|Kwaku is the Wednesday name.
Da bɛn na wɔwoo Afia sɛ yɛhwɛ ne kradin a?|Fida|Benada|Memeneda|Yawda|Afia is a Friday name.
Abɔfra din a ɛkyerɛ da a wɔwoo no no yɛ dɛn?|Kradin|Abusua din|Kurom din|Dibea|A kradin identifies the day of birth.
Sɛ wɔreto abɔfra din a, na wɔreyɛ dɛn?|Abadintoɔ|Ayie|Akwasidae|Aguadiɛ|Abadintoɔ is a naming ceremony.
Sɛ obi wu a, amanne bɛn na wɔyɛ de kae no?|Ayie|Ayeforɔhyia|Abadintoɔ|Bɔɔlobɔ|Ayie refers to funeral rites.
Dɛn na yɛde kyerɛ awerɛhoɔ wɔ ayie ase?|Kwadwom|Aborɔme|Agodie|Nkonimdie|A lament expresses grief.
Sɛ ɔhohoɔ ba fie a, asɛm bɛn na yɛde gye no?|Akwaaba|Da yie|Nante yie|Kɔ fie|Akwaaba welcomes a visitor.
Amammerɛ mu, sɛ woregye adeɛ wɔ ɔpanin nsam a, nsa bɛn na wode gye?|Nsa nifa|Nsa benkum nko ara|Nan nifa|Nan benkum|The right hand is a customary sign of respect.`,
    ),
    ...items(
      'Abusua ne ahennie',
      `
Wo maame nuabarima yɛ wo …|Wɔfa|Agya|Ba|Nana barima|Wɔfa is a maternal uncle.
Wo papa papa yɛ wo …|Nana barima|Nuabarima|Ba|Wɔfa|Your father’s father is your grandfather.
Wo maame maame yɛ wo …|Nana baa|Babaa|Nuabaa|Wɔfa|Your mother’s mother is your grandmother.
Hwan na ɔdi abusua anim sɛ abusua no panin?|Abusuapanin|Ɔkyerɛkyerɛni|Ɔkwantufoɔ|Ɔtɔnfoɔ|Abusuapanin heads the extended family.
Asantefoɔ abusua mu no, ɔba di hwan abusua akyi?|Ne maame|Ne papa|Ne yɔnko|Ne kyerɛkyerɛni|Asante descent is traditionally matrilineal.
Hwan na ɔkasa ma ɔhene wɔ badwa mu sɛ ne kasamafoɔ?|Ɔkyeame|Ɔkyerɛkyerɛni|Ɔdɔkota|Ɔtwerɛfoɔ|The ɔkyeame is the chief’s spokesperson.
Baabi a ɔhene te di adeɛ no, yɛfrɛ hɔ sɛn?|Ahemfie|Sukuu|Dwadibea|Ayaresabea|Ahemfie is the palace.
Asɛmfua bɛn na ɛkyerɛ ɔman no mu ɔbaa a ɔdi adeɛ sɛ queen mother?|Ɔhemaa|Akuafoɔ|Akwantufoɔ|Abɔfra|Ɔhemaa names the queen mother.
Dɛn na ɛyɛ ahennie ho sɛnkyerɛnne wɔ Asante amammerɛ mu?|Akonnwa|Pɛnsere|Kuruwa|Krataa|The stool symbolises authority.
Hwan na ɔbɔ dawuro de ɔhene asɛm kɔma kuromfoɔ?|Ɔdawurubɔfoɔ|Okuafoɔ|Ɔdɔkota|Ɔkyerɛkyerɛni|A town crier communicates public announcements.`,
    ),
    ...items(
      'Anansesɛm ne nwoma',
      `
Anansesɛm mu aboa bɛn na wɔtaa de nyansa ne aniteɛ hyɛ no?|Ananse|Odwan|Akokɔ|Pɔnkɔ|Ananse is the familiar trickster.
“Ti koro nkɔ agyina.” Dɛn na ɛkyerɛ?|Yɛnhwehwɛ afoforɔ adwene|Yɛnna nkutoo|Yɛnni agorɔ|Yɛnkɔtɔ aduane|Consulting others helps in deliberation.
“Dua koro gye mframa a, ɛbu.” Dɛn na ɛkyerɛ?|Kabom ho hia|Yɛntwa nnua nyinaa|Mframa nyinaa yɛ papa|Ɛsɛ sɛ yɛda|A lone tree illustrates the value of unity.
“Obi nnim a, obi kyerɛ.” Dɛn na ɛkyerɛ?|Yɛtumi sua adeɛ firi afoforɔ hɔ|Obiara nim biribiara|Sua adeɛ nni mfasoɔ|Yɛnnkasa da|Those who know can teach others.
“Ɔbarima no ho yɛ den sɛ ɔsebɔ.” Kasasu bɛn na ɛwɔ ha?|Ntotoho|Abisadeɛ|Nkyia|Abadintoɔ|Sɛ makes an explicit comparison.
“Dua no kasa kyerɛɛ me.” Dɛn na dua no yɛeɛ a ɛyɛ onipa su?|Ɛkasaeɛ|Ɛnyiniiɛ|Ɛsow aba|Ɛgyee mframa|Giving speech to a tree is personification.
Nwoma mu deɛ ɔtwerɛɛ asɛm no yɛ …|Ɔtwerɛfoɔ|Ɔkenkanfoɔ|Ɔtɔfoɔ|Ɔsraani|An author writes the work.
Sɛ yɛka asɛm bi mu beaeɛ a, yɛreka …|Baabi a asɛm no siiɛ|Deɛ ɔtɔɔ nwoma no|Nwoma no boɔ|Nwoma no kɔla|The setting includes where events occur.
Ama hunuu sika wɔ kwan so de maa ne wura. Suban bɛn na Ama daa no adi?|Nokorɛdie|Awiɛyɛ|Ahoɔyaw|Abufuo|Returning money demonstrates honesty.
Kofi ne Yaw kyɛɛ wɔn aduane maa ɔhohoɔ. Su bɛn na wɔdaa no adi?|Ayamyɛ|Pɛsɛmenkominya|Ahoɔyaw|Abufuo|Sharing a meal shows generosity.`,
    ),
    ...items(
      'Tie ne kasa',
      `
Ɔkyia bɛn na yɛde kyia anɔpa?|Maakye|Maaha|Maadwo|Da yie|Maakye is the morning greeting.
Sɛ awia bɔ a, yɛkyia sɛn?|Maaha|Maakye|Maadwo|Da yie|Maaha is an afternoon greeting.
Ɔkyia bɛn na yɛde kyia anwummerɛ?|Maadwo|Maakye|Maaha|Mema wo afirihyia pa|Maadwo is the evening greeting.
Sɛ obi yɛ wo papa a, wobɛka sɛn?|Meda wo ase|Kɔ fie|Gyae me|Mennim|Meda wo ase expresses thanks.
Asɛm bɛn na yɛde srɛ adeɛ wɔ obu mu?|Mepa wo kyɛw|Mempɛ|Firi ha|Kɔ|Mepa wo kyɛw means please.
Wopɛ sɛ wohunu obi din a, wobɛbisa sɛn?|Wo din de sɛn?|Wokɔ he?|Wo ho te sɛn?|Ɛyɛ dɛn?|Din means name.
“Wo ho te sɛn?” Mmuaeɛ a ɛfata ne …|Me ho yɛ|Me din de Kofi|Mekɔ Kumase|Ɛyɛ Dwoada|Me ho yɛ means I am well.
“Kɔfa nsuo bra.” Dɛn na wɔpɛ sɛ wode ba?|Nsuo|Aduane|Nwoma|Ntoma|Nsuo means water.
“Ɔkyena yɛbɛkɔ sukuu.” Da bɛn na yɛbɛkɔ?|Ɔkyena|Ɛnnora|Ɛnnɛ|Nnawɔtwe a atwam|Ɔkyena means tomorrow.
Ama kaa sɛ, “Merekɔ dwam akɔtɔ borɔdeɛ.” Ɛhe na Ama rekɔ?|Dwam|Sukuu|Asɔre|Ahemfie|Dwam is the market.`,
    ),
  ],
  written: [
    [
      'Atwerɛ',
      'Twerɛ nsɛmfa mmiɛnsa fa wo sukuu ho.',
      9,
      'Award 3 for relevant details, 3 for organisation across three paragraphs and 3 for Twi expression and orthography.',
    ],
    [
      'Nteaseɛ',
      'Ama kɔɔ dwam Fida. Ɔtɔɔ borɔdeɛ maa ne maame. Ɛhe na ɔkɔeɛ? Da bɛn? Dɛn na ɔtɔeɛ? Hwan na ɔtɔ maa no?',
      4,
      'One each for dwam, Fida, borɔdeɛ, ne maame. Accept complete sentences.',
    ],
    [
      'Nkyerɛaseɛ',
      'Translate into Twi. I am going to school. My mother is at home.',
      4,
      'Merekɔ sukuu. Me maame wɔ fie. Award 1 each for subject and predicate per sentence. Allow equivalent forms.',
    ],
    [
      'Nkyerɛaseɛ',
      'Translate into English. Yaw kɔɔ Kumase ɛnnora. Ɔkɔsraa ne wɔfa.',
      4,
      'Yaw went to Kumasi yesterday. He visited his maternal uncle. Award 1 for journey, 1 for time, 1 for visit and 1 for relationship.',
    ],
    [
      'Kasa ho mmara',
      '“Kofi di aduane.” Yi din mmienu ne adeyɛ asɛm no firi mu.',
      3,
      'Nouns Kofi and aduane, verb di. One mark each.',
    ],
    [
      'Atwerɛ',
      'Twerɛ krataa kɔma wo yɔnko, na ka mo kurom afahyɛ bi ho asɛm kyerɛ no.',
      8,
      'Letter format 2, occasion and place 2, activities 2, appropriate language 2.',
    ],
  ],
};
export const languages = [twi, french, arabic];
