/**
 * Interface text in English, German and French. `{name}` marks a value filled in at run time.
 * English is the source. German and French are first drafts: Green Award should check them before release.
 */
export const UI = {
  // Language switch
  'lang.label': { en: 'Language', de: 'Sprache', fr: 'Langue' },

  // Words that differ per workspace (Seagoing audits a ship; Inland inspects a vessel)
  'sea.audit': { en: 'Audit', de: 'Audit', fr: 'Audit' },
  'sea.audits': { en: 'Audits', de: 'Audits', fr: 'Audits' },
  'sea.units': { en: 'Ships', de: 'Schiffe', fr: 'Navires' },
  'inland.audit': { en: 'Inspection', de: 'Inspektion', fr: 'Inspection' },
  'inland.audits': { en: 'Inspections', de: 'Inspektionen', fr: 'Inspections' },
  'inland.units': { en: 'Vessels', de: 'Schiffe', fr: 'Bateaux' },

  // Sidebar groups
  'nav.overview': { en: 'Overview', de: 'Übersicht', fr: 'Vue d’ensemble' },
  'nav.certification': { en: 'Certification', de: 'Zertifizierung', fr: 'Certification' },
  'nav.register': { en: 'Register', de: 'Register', fr: 'Registre' },
  'nav.insights': { en: 'Insights', de: 'Auswertungen', fr: 'Analyses' },
  'nav.checklistAdmin': { en: 'Checklist admin', de: 'Checklisten-Verwaltung', fr: 'Gestion des listes de contrôle' },
  'nav.administration': { en: 'Administration', de: 'Verwaltung', fr: 'Administration' },
  // Sidebar items
  'nav.dashboard': { en: 'Dashboard', de: 'Dashboard', fr: 'Tableau de bord' },
  'nav.my': { en: 'My {items}', de: 'Meine {items}', fr: 'Mes {items}' },
  'nav.plan': { en: 'Plan {item}', de: '{item} planen', fr: 'Planifier {item}' },
  'nav.planning': { en: 'Planning', de: 'Planung', fr: 'Planification' },
  'nav.sync': { en: 'Field app sync', de: 'App-Synchronisierung', fr: 'Synchronisation de l’application' },
  'nav.library': { en: 'Library', de: 'Bibliothek', fr: 'Bibliothèque' },
  'nav.findings': { en: 'Findings', de: 'Feststellungen', fr: 'Constatations' },
  'nav.reports': { en: 'Reports', de: 'Berichte', fr: 'Rapports' },
  'nav.certificates': { en: 'Certificates', de: 'Zertifikate', fr: 'Certificats' },
  'nav.invoices': { en: 'Invoices', de: 'Rechnungen', fr: 'Factures' },
  'nav.applications': { en: 'Applications', de: 'Anträge', fr: 'Demandes' },
  'nav.companies': { en: 'Companies', de: 'Unternehmen', fr: 'Entreprises' },
  'nav.types.sea': { en: 'Ship and audit types', de: 'Schiffs- und Audittypen', fr: 'Types de navires et d’audits' },
  'nav.types.inland': { en: 'Vessel and inspection types', de: 'Schiffs- und Inspektionstypen', fr: 'Types de bateaux et d’inspections' },
  'nav.statistics': { en: 'Statistics', de: 'Statistiken', fr: 'Statistiques' },
  'nav.shipWaste': { en: 'Ship waste module', de: 'Schiffsabfall-Modul', fr: 'Module déchets des navires' },
  'nav.co2': { en: 'CO₂ registrations', de: 'CO₂-Registrierungen', fr: 'Enregistrements CO₂' },
  'nav.questions': { en: 'Question bank', de: 'Fragenkatalog', fr: 'Banque de questions' },
  'nav.builder': { en: 'Checklist builder', de: 'Checklisten-Editor', fr: 'Éditeur de listes' },
  'nav.checklists': { en: 'Checklists', de: 'Checklisten', fr: 'Listes de contrôle' },
  'nav.matrix': { en: 'Assignment matrix', de: 'Zuordnungsmatrix', fr: 'Matrice d’affectation' },
  'nav.users': { en: 'Users and roles', de: 'Benutzer und Rollen', fr: 'Utilisateurs et rôles' },
  'nav.signOut': { en: 'Sign out', de: 'Abmelden', fr: 'Se déconnecter' },

  // Audit sheet: one requirement
  'q.points': { en: '{n} pts', de: '{n} Pkt.', fr: '{n} pts' },
  'q.max': { en: 'Max {n}', de: 'Max. {n}', fr: 'Max {n}' },
  'q.score': { en: 'Score', de: 'Punkte', fr: 'Score' },
  'q.ofMax': { en: 'of {n}', de: 'von {n}', fr: 'sur {n}' },
  'q.fullPoints': { en: 'Full points', de: 'Volle Punkte', fr: 'Points complets' },
  'q.clearScore': { en: 'Clear', de: 'Löschen', fr: 'Effacer' },
  'q.vsMax': { en: '{n} vs max', de: '{n} ggü. Max.', fr: '{n} vs max' },
  'q.alternative': { en: 'Alternative', de: 'Alternative', fr: 'Alternative' },
  'q.basic': { en: 'Basic', de: 'Basis', fr: 'Base' },
  'q.visual': { en: 'Visual', de: 'Sichtprüfung', fr: 'Visuel' },
  'q.focus': { en: 'Inspection focus:', de: 'Prüfschwerpunkt:', fr: 'Point d’attention :' },
  'q.interpretation': { en: 'Question interpretation:', de: 'Auslegung der Frage:', fr: 'Interprétation de la question :' },
  'q.remark': { en: 'Remark', de: 'Bemerkung', fr: 'Remarque' },
  'q.photos': { en: 'Photos noted: {n}', de: 'Fotos vermerkt: {n}', fr: 'Photos notées : {n}' },
  'q.raiseFinding': { en: 'Raise finding', de: 'Feststellung erfassen', fr: 'Signaler une constatation' },
  'q.finding': { en: 'Finding: {severity}', de: 'Feststellung: {severity}', fr: 'Constatation : {severity}' },
  'q.findingLabel': { en: 'Finding', de: 'Feststellung', fr: 'Constatation' },
  'q.removeFinding': { en: 'Remove finding', de: 'Feststellung entfernen', fr: 'Retirer la constatation' },
  'q.removeFindingText': { en: 'The finding on {code} is removed. Your answer and remark stay.', de: 'Die Feststellung zu {code} wird entfernt. Ihre Antwort und Bemerkung bleiben erhalten.', fr: 'La constatation sur {code} est retirée. Votre réponse et votre remarque sont conservées.' },
  'q.chooseSeverity': { en: 'Choose a category', de: 'Kategorie wählen', fr: 'Choisir une catégorie' },
  'q.cancel': { en: 'Cancel', de: 'Abbrechen', fr: 'Annuler' },
  'q.showInChecklist': { en: 'Show in checklist', de: 'In Checkliste zeigen', fr: 'Afficher dans la liste' },
  'q.remarkPlaceholder': { en: 'Remark', de: 'Bemerkung', fr: 'Remarque' },
  // Answers
  'ans.yes': { en: 'Yes', de: 'Ja', fr: 'Oui' },
  'ans.no': { en: 'No', de: 'Nein', fr: 'Non' },
  'ans.na': { en: 'N/A', de: 'Entfällt', fr: 'S.O.' },
  'ans.complied': { en: 'Complied', de: 'Erfüllt', fr: 'Conforme' },
  'ans.notComplied': { en: 'Not complied', de: 'Nicht erfüllt', fr: 'Non conforme' },
  'ans.ok': { en: 'Satisfactory', de: 'Zufriedenstellend', fr: 'Satisfaisant' },
  'ans.nok': { en: 'Not satisfactory', de: 'Nicht zufriedenstellend', fr: 'Non satisfaisant' },
  // Severities
  'sev.Critical': { en: 'Critical', de: 'Kritisch', fr: 'Critique' },
  'sev.Major': { en: 'Major', de: 'Schwer', fr: 'Majeure' },
  'sev.Minor': { en: 'Minor', de: 'Gering', fr: 'Mineure' },
  'sev.Observation': { en: 'Observation', de: 'Beobachtung', fr: 'Observation' },
  'sev.ImprovementNote': { en: 'Improvement note', de: 'Verbesserungshinweis', fr: 'Note d’amélioration' },
  // Element status
  'el.pass': { en: 'Minimum met', de: 'Minimum erreicht', fr: 'Minimum atteint' },
  'el.below': { en: 'Below minimum', de: 'Unter Minimum', fr: 'Sous le minimum' },
  'el.open': { en: 'In progress', de: 'In Bearbeitung', fr: 'En cours' },
  'el.na': { en: 'Not applicable', de: 'Nicht zutreffend', fr: 'Non applicable' },
  'el.interview': { en: 'Interview:', de: 'Gesprächspartner:', fr: 'Entretien :' },
  'el.asked': { en: 'Asked to:', de: 'Gefragt an:', fr: 'Posée à :' },
  'el.askedAll': { en: 'Whole element asked to:', de: 'Ganzes Element gefragt an:', fr: 'Tout l’élément posé à :' },
  'el.suggested': { en: 'Suggested by the checklist', de: 'Von der Checkliste vorgeschlagen', fr: 'Proposé par la checklist' },

  // Audit sheet: toolbar and banners
  'sheet.laptop': { en: 'Laptop view', de: 'Laptop-Ansicht', fr: 'Vue ordinateur' },
  'sheet.app': { en: 'Field app view', de: 'App-Ansicht', fr: 'Vue application' },
  'sheet.online': { en: 'Online · all changes saved', de: 'Online · alle Änderungen gespeichert', fr: 'En ligne · modifications enregistrées' },
  'sheet.offlineQueued': { en: 'Offline · {n} queued', de: 'Offline · {n} in Warteschlange', fr: 'Hors ligne · {n} en attente' },
  'sheet.goOffline': { en: 'Simulate going offline', de: 'Offline-Betrieb simulieren', fr: 'Simuler une coupure' },
  'sheet.reconnect': { en: 'Reconnect and sync', de: 'Verbinden und synchronisieren', fr: 'Reconnecter et synchroniser' },
  'sheet.submit': { en: 'Submit for review', de: 'Zur Prüfung einreichen', fr: 'Soumettre pour revue' },
  'sheet.return': { en: 'Return', de: 'Zurückgeben', fr: 'Renvoyer' },
  'sheet.approve': { en: 'Approve', de: 'Genehmigen', fr: 'Approuver' },
  'sheet.offlineBanner': {
    en: 'You are offline. {n} change(s) saved on this device only. They are sent when you reconnect.',
    de: 'Sie sind offline. {n} Änderung(en) nur auf diesem Gerät gespeichert. Sie werden beim Verbinden gesendet.',
    fr: 'Vous êtes hors ligne. {n} modification(s) enregistrée(s) sur cet appareil uniquement, envoyée(s) à la reconnexion.',
  },
} as const satisfies Record<string, Record<'en' | 'de' | 'fr', string>>;

export type UiKey = keyof typeof UI;
