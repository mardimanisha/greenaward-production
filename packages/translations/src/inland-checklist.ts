/**
 * Inland checklist (GAF Inland requirements, list B) in German and French, keyed by question id.
 * English stays in the checklist data itself (apps/web/public/data/gaf-checklists.json).
 *
 * DRAFT: written for the platform, not yet checked by Green Award. These are requirement texts, so Green Award must
 * review them before inspectors rely on them. Keep the ids in step with the checklist data (a test checks this).
 */
type Text = { text: string; prompt?: string };
type Lang2 = { de: Text; fr: Text };

const P = {
  fuels: { de: 'Nutzt das Schiff einen der folgenden alternativen Kraftstoffe für den Antrieb?', fr: 'Le bateau utilise-t-il l’un des carburants alternatifs suivants pour la propulsion ?' },
  propulsion: { de: 'Welche Energiesparmaßnahmen wurden an Antrieb und Rumpf getroffen?', fr: 'Quelles mesures d’économie d’énergie ont été prises sur la propulsion et la coque ?' },
  equipped: { de: 'Ist das Schiff ausgestattet mit', fr: 'Le bateau est-il équipé de' },
  other: { de: 'Welche weiteren technischen Maßnahmen wurden getroffen, um Energieverbrauch und Emissionen zu senken?', fr: 'Quelles autres mesures techniques ont été prises pour réduire la consommation d’énergie et les émissions ?' },
};

const q = (de: string, fr: string, prompt?: keyof typeof P): Lang2 => ({
  de: { text: de, ...(prompt ? { prompt: P[prompt].de } : {}) },
  fr: { text: fr, ...(prompt ? { prompt: P[prompt].fr } : {}) },
});

export const INLAND_ELEMENTS: Record<string, { de: string; fr: string }> = {
  B10: { de: 'Kraftstoffe', fr: 'Carburants' },
  B20: { de: 'Energiesparmaßnahmen an Antrieb/Rumpf', fr: 'Économies d’énergie sur la propulsion/la coque' },
  B30: { de: 'Kraftstoffeinsparung', fr: 'Économie de carburant' },
  B40: { de: 'Abfall und Wartung', fr: 'Déchets et entretien' },
  B50: { de: 'Vermeidung von Verschmutzung', fr: 'Prévention de la pollution' },
  B60: { de: 'Sicherheit', fr: 'Sécurité' },
  B70: { de: 'Emissionsminderung', fr: 'Réduction des émissions' },
};

export const INLAND_QUESTIONS: Record<string, Lang2> = {
  'IB-B10a': q('LNG als Monokraftstoff', 'GNL comme carburant unique', 'fuels'),
  'IB-B10b': q('LNG als Dual-Fuel', 'GNL en bicarburation', 'fuels'),
  'IB-B10c': q('LBM (Bio-LNG)', 'LBM (bio-GNL)', 'fuels'),
  'IB-B10d': q('GTL', 'GTL', 'fuels'),
  'IB-B10e': q('HVO (Biokraftstoff) (Punkte je nach Beimischungsanteil)', 'HVO (biocarburant) (points selon le pourcentage en additif)', 'fuels'),
  'IB-B10f': q('Wasserstoff (grün oder blau, als Kraftstoff)', 'Hydrogène (vert ou bleu, comme carburant)', 'fuels'),
  'IB-B10g': q('Wasserstoff (grün oder blau, in einer Brennstoffzelle)', 'Hydrogène (vert ou bleu, dans une pile à combustible)', 'fuels'),
  'IB-B10h': q('Methanol (grün oder blau, als Kraftstoff)', 'Méthanol (vert ou bleu, comme carburant)', 'fuels'),
  'IB-B10i': q('Methanol (grün oder blau, in einer Brennstoffzelle)', 'Méthanol (vert ou bleu, dans une pile à combustible)', 'fuels'),

  'IB-B20a': q('Diesel-elektrischer oder LNG-elektrischer Hauptantrieb', 'Propulsion principale diesel-électrique ou GNL-électrique', 'propulsion'),
  'IB-B20b': q('Diesel-elektrisches oder LNG-elektrisches Bugstrahlruder', 'Propulseur d’étrave diesel-électrique ou GNL-électrique', 'propulsion'),
  'IB-B20c': q('Batteriebetriebenes Bugstrahlruder', 'Propulseur d’étrave alimenté par batteries', 'propulsion'),
  'IB-B20d': q('Energiesparende Ruderanlage', 'Système de gouvernail économe en énergie', 'propulsion'),
  'IB-B20e': q('Hydraulischer Wellengenerator oder Alternative', 'Génératrice d’arbre hydraulique ou alternative', 'propulsion'),
  'IB-B20f': q('Gegenläufiger Ruderpropeller', 'Hélice-gouvernail contrarotative'),
  'IB-B20g': q('Düse', 'Tuyère'),
  'IB-B20h': q('Energiesparender Propeller', 'Hélice économe en énergie'),
  'IB-B20i': q('Rumpfanpassungen (z. B. Luftschmierung, einklappbarer Tunnel, Strömungsplatte, Wulstbug, Wasserlinienverlängerung)', 'Modifications de coque (p. ex. lubrification par air, tunnel rétractable, plaque de flux, bulbe d’étrave, allongement de la flottaison)'),
  'IB-B20j': q('Ungiftige harte Rumpfbeschichtung (100 % frei von Zinn, Kupfer und Bioziden)', 'Revêtement de coque dur non toxique (100 % sans étain, cuivre ni biocide)'),
  'IB-B20k': q('Alternative zu B20j: biozidfreies Antifouling', 'Alternative à B20j : antifouling sans biocide'),

  'IB-B30a': q('Bescheinigung über einen Kurs zum sparsamen Fahren an Bord? (Alternative: E-Learning-Kurs, 5 Punkte)', 'Certificat de formation à l’économie de carburant à bord ? (Alternative : formation en ligne, 5 points)'),
  'IB-B30b': q('Kraftstoffverbrauchsmesser an den Hauptmotoren', 'Débitmètre(s) de carburant sur le(s) moteur(s) principal(aux)'),
  'IB-B30c': q('Intelligenter Verbrauchsmesser (Tempomat, A-Tempomat mit Kraftstoffverbrauchsmesser)', 'Compteur de consommation intelligent (régulateur de vitesse, A-Tempomat combiné à un débitmètre)'),
  'IB-B30d': q('Track-Pilot oder ähnliches System mit Totmannalarm und Sensoren zur Bewegungsüberwachung', 'Pilote de trajectoire ou système similaire avec alarme homme-mort et capteurs de mouvement'),
  'IB-B30e': q('Wärmetauscher (z. B. zur Nutzung der Motorwärme für Warmwasser)', 'Échangeur de chaleur (p. ex. pour chauffer l’eau avec la chaleur du moteur)'),
  'IB-B30f': q('Ankerpfahl/Ankerpfähle (Spud)', 'Pieu(x) d’ancrage (spud)'),
  'IB-B30g': q('Batterien für mindestens 24 Stunden Bordnetzversorgung', 'Batteries pour au moins 24 heures d’usage domestique'),
  'IB-B30h': q('Batterien für mindestens 6 Stunden Bordnetzversorgung', 'Batteries pour au moins 6 heures d’usage domestique'),
  'IB-B30i': q('Nutzung von Landstrom, d. h. 10 Stunden pro Woche oder mindestens 500 Stunden pro Jahr (Rechnungsnachweis erforderlich)', 'Utilisation de l’alimentation à quai : 10 heures par semaine ou au moins 500 heures par an (justificatif de facturation requis)'),
  'IB-B30j': q('Erfassung der CO2-Emissionen pro Fahrt/Tonne/Kilometer nach dem Green Award CO2-Berechnungsformular', 'Enregistrement des émissions de CO2 par trajet/tonne/kilomètre selon le formulaire de calcul CO2 Green Award'),
  'IB-B30k': q('Alternative zu B30j: Erfassung der CO2-Emissionen pro Fahrt/Tonne/Kilometer mit einer anderen Methode, Prüfung durch das Green Award Büro', 'Alternative à B30j : enregistrement des émissions de CO2 par trajet/tonne/kilomètre selon une autre méthode, à valider par le bureau Green Award'),

  'IB-B40a': q('Ist das Schiff nach ISO 14001 zertifiziert?', 'Le bateau est-il certifié ISO 14001 ?'),
  'IB-B40b': q('Alternative zu B40a: Wird der Schiffsumweltplan (SMP) oder ein gleichwertiger Plan an Bord befolgt?', 'Alternative à B40a : le plan environnemental du bateau (SMP) ou équivalent est-il appliqué à bord ?'),
  'IB-B40c': q('Pflichtalternative zu B40a/b: Gibt es Aufzeichnungen über die Entsorgung von Bilgenabfällen (Ölkontrollbuch) sowie Kunststoff-, Haus-, Schiffs- und kleinen Chemieabfällen?', 'Alternative obligatoire à B40a/b : existe-t-il un registre d’élimination des déchets de cale (carnet de contrôle des huiles) ainsi que des plastiques, déchets ménagers, déchets du bord et petits déchets chimiques ?'),
  'IB-B40d': q('Sind geeignete Auffangwannen unter den Motoren vorhanden?', 'Des bacs d’égouttage adaptés sont-ils présents sous les moteurs ?'),
  'IB-B40e': q('Ist die Bilge sauber (frei von Öl, Fett und anderen Stoffen)?', 'La cale est-elle propre (exempte d’huile, de graisse et d’autres matières) ?'),
  'IB-B40f': q('Wird ein Mikrofiltersystem für Schmieröl verwendet?', 'Un système de microfiltration de l’huile de lubrification est-il utilisé ?'),
  'IB-B40g': q('Verfügt das Schiff über ein von Green Award anerkanntes System für geplante Wartung? (IVR Loss Prevention Inspection oder Alternative, Punkte je nach Umsetzungsgrad)', 'Le bateau dispose-t-il d’un système de maintenance planifiée approuvé par Green Award ? (IVR Loss Prevention Inspection ou alternative, score selon le degré de mise en œuvre)'),

  'IB-B50a': q('Hat das Schiff zertifizierte Wellendichtungen (innen und außen)?', 'Le bateau est-il équipé de joints d’arbre d’hélice certifiés (intérieur et extérieur) ?'),
  'IB-B50b': q('Wird die Propellerwelle mit umweltverträglichen Schmierstoffen (EAL) oder Schmierstoffen mit EU-Ecolabel (Fett oder Öl) geschmiert?', 'L’arbre d’hélice est-il lubrifié avec des lubrifiants respectueux de l’environnement (EAL) ou porteurs de l’Écolabel européen (graisse ou huile) ?'),
  'IB-B50c': q('Ist das Schiff mit zertifizierten wassergeschmierten Propellerwellen ausgestattet? (Alternative zu B50a+b)', 'Le bateau est-il équipé d’arbre(s) d’hélice lubrifié(s) à l’eau et certifié(s) ? (alternative à B50a+b)'),
  'IB-B50d': q('Hat das Schiff Ruderkokerdichtungen?', 'Le bateau a-t-il des joints de jaumière ?'),
  'IB-B50e': q('Zu B50d: Werden umweltverträgliche Schmierstoffe (EAL) oder Schmierstoffe mit EU-Ecolabel verwendet?', 'Pour B50d : des lubrifiants respectueux de l’environnement (EAL) ou porteurs de l’Écolabel européen sont-ils utilisés ?'),
  'IB-B50f': q('Sind die Bunkertanks mit einem fest installierten Hochstandalarm ausgestattet?', 'Les soutes sont-elles équipées d’une alarme de niveau haut permanente ?'),
  'IB-B50g': q('Ist eine Sicherheitscheckliste für das Bunkern eingeführt?', 'Une liste de contrôle de sécurité pour le soutage a-t-elle été mise en place ?'),
  'IB-B50h': q('Ist an Bord ein geschlossener Grauwasserkreislauf einschließlich Abgabestelle in Betrieb?', 'Un circuit fermé d’eaux grises, avec point de rejet, est-il en service à bord ?'),
  'IB-B50i': q('Ist an Bord eine Abwasserbehandlungsanlage in Betrieb?', 'Un système de traitement des eaux usées est-il en service à bord ?'),

  'IB-B60a': q('Werden alle sechs Monate Brandschutzübungen durchgeführt?', 'Des exercices incendie ont-ils lieu tous les six mois ?'),
  'IB-B60b': q('Werden alle sechs Monate Mann-über-Bord-Übungen durchgeführt?', 'Des exercices d’homme à la mer ont-ils lieu tous les six mois ?'),
  'IB-B60c': q('Nimmt das Schiff an der Plattform Zero Incidents teil?', 'Le bateau participe-t-il à la plateforme Zero Incidents ?'),
  'IB-B60d': q('Wird persönliche Schutzausrüstung (z. B. Helm, Rettungsweste, Gehörschutz) nachweislich genutzt?', 'L’utilisation d’équipements de protection individuelle (casque, gilet de sauvetage, protection auditive) est-elle démontrée ?'),
  'IB-B60e': q('Sind konventionelle Batterien in säurebeständigen Behältern untergebracht? (Ladeleistung >0,2 kW und <3,0 kW)', 'Les batteries conventionnelles sont-elles placées dans des bacs résistant aux acides ? (puissance de charge >0,2 kW et <3,0 kW)'),
  'IB-B60f': q('Werden wartungsfreie Gelbatterien verwendet? (Ladeleistung >0,2 kW und <3,0 kW)', 'Des batteries gel sans entretien sont-elles utilisées ? (puissance de charge >0,2 kW et <3,0 kW)'),
  'IB-B60g': q('Füllstandsanzeigen an den seitlichen Ballasttanks oder Stabilitätssoftware', 'Indicateurs de niveau sur les ballasts latéraux ou logiciel de stabilité', 'equipped'),
  'IB-B60h': q('Einer Reling, die die Besatzung vor dem Überbordgehen schützt', 'Un garde-corps protégeant l’équipage contre les chutes par-dessus bord', 'equipped'),
  'IB-B60i': q('Einem Brückenhöhensensor, der bei zu geringer Durchfahrtshöhe Alarm auslöst?', 'Un capteur de hauteur sous pont déclenchant une alarme en cas de tirant d’air insuffisant ?', 'equipped'),
  'IB-B60j': q('Einem zweiten Radar', 'Un second radar', 'equipped'),
  'IB-B60k': q('Falls B30d nicht vorhanden: einem Totmannalarm im Steuerhaus mit Sensoren zur Bewegungsüberwachung', 'Si B30d absent : une alarme homme-mort en timonerie avec capteurs de mouvement', 'equipped'),

  'IB-B70a': q('Landstromanlage (technische Angaben siehe Lesehilfe)', 'Installation d’alimentation à quai (spécifications techniques : voir le guide de lecture)', 'other'),
  'IB-B70b': q('Solarmodule zur Batterieladung (5-10-15 Punkte je nach Anwendung)', 'Panneaux solaires alimentant les batteries (5-10-15 points selon l’application)', 'other'),
  'IB-B70c': q('Windturbinen zur Batterieladung', 'Éoliennes alimentant les batteries', 'other'),
  'IB-B70d': q('Energieeffiziente Innen- und Außenbeleuchtung', 'Éclairage intérieur et extérieur économe en énergie', 'other'),
  'IB-B70e': q('System mit Gaspendelventilen für luftdichten Zugang zu den Ladetanks. Halbfest an den Butterworth-Öffnungen aller Ladetanks: 5 Punkte. Fest an den Tankdeckdurchführungen aller Ladetanks: 10 Punkte', 'Système de soupapes de vapeur assurant un accès étanche aux citernes. Semi-permanent sur les ouvertures Butterworth de toutes les citernes : 5 points. Permanent sur les traversées du pont-citerne de toutes les citernes : 10 points', 'other'),
};
