# Pass Concours

L'application pour réussir son concours (Bénin d'abord). Un seul dossier, 4 parties :

```
pass-concours/
├── shared/   les « formes » des données (un concours, une épreuve…), écrites une seule fois
├── api/      le serveur : Node.js + Express + PostgreSQL. Il garde les concours, les questions, les paiements
├── admin/    le back-office : site web (React + Vite) où l'équipe ajoute concours et questions
└── mobile/   l'application du candidat : React Native + Expo (Android d'abord)
```

L'API, le back-office et l'application utilisent tous `shared/`. Si tu changes la forme d'un concours
dans `shared/src/index.ts`, TypeScript te montre partout ce qu'il faut adapter.

---

## Étape 0 — Installer les outils (une seule fois)

1. **Node.js 22** (version LTS) : https://nodejs.org
2. **PostgreSQL 16** : https://www.postgresql.org/download/ — note bien le mot de passe de l'utilisateur `postgres`.
3. **Git** : https://git-scm.com
4. Sur ton téléphone Android : l'application **Expo Go** (Play Store).
5. Un éditeur : **VS Code**.

## Étape 1 — Récupérer le projet et installer les modules

```bash
cd pass-concours
npm install                 # installe shared, api et admin
cd mobile && npm install    # l'application s'installe à part
cd ..
git init && git add . && git commit -m "Départ du projet Pass Concours"
```

## Étape 2 — Créer la base de données

1. Crée une base vide nommée `passconcours` :
   ```bash
   psql -U postgres -c "CREATE DATABASE passconcours"
   ```
2. Copie `api/.env.example` en `api/.env` et remplace `MOT_DE_PASSE` par le tien.
3. Crée les tables puis ajoute les 8 concours du Bénin :
   ```bash
   npm run db:init     # → « Base créée : 34 tables »
   npm run seed        # → une ligne ✔ par concours
   npm run seed:contenu  # → matières, thèmes, 142 QCM, 16 quiz et 7 tests de niveau, tous « à relire »
   npm run verifier    # affiche le parcours d'un candidat Douanes, pour contrôler
   ```
   ⚠️ `db:init` efface tout. À n'utiliser qu'au départ, jamais sur la vraie base en ligne.

### Faire évoluer la base (sans rien effacer)

Pour ajouter une table ou une colonne, ne touche pas à `schema.sql` : crée un nouveau fichier
`api/db/migrations/002-ce-qui-change.sql` (numéro suivant), puis :
```bash
npm run db:migrer   # applique seulement les migrations pas encore passées
```
On peut le lancer sans risque, aussi sur la base en ligne. Ne modifie jamais une migration déjà appliquée :
crée-en une nouvelle. Chaque migration se fait en entier ou pas du tout.

## Étape 3 — Lancer le serveur (API)

```bash
npm run api
```
Ouvre http://localhost:3000/sante → tu dois voir `{"ok":true,"concours":8}`.

Routes déjà prêtes :
| Adresse | Ce qu'elle renvoie |
|---|---|
| `GET /sante` | le serveur et la base répondent |
| `GET /concours?pays=BJ` | la liste des concours publiés du Bénin |
| `GET /concours/7` | la fiche complète : profils, étapes, épreuves, pièces, communiqués |
| `POST /auth/code` | **application** : `{ telephone }` → envoie un code à 6 chiffres par SMS (voir « Connexion des candidats ») |
| `POST /auth/verifier` | **application** : `{ telephone, code }` → `{ jeton, candidat, nouveau }` (`nouveau` : afficher le profil de départ A3) |
| `POST /auth/deconnexion` | **application** (jeton) : ferme la session de ce téléphone |
| `GET /moi` · `PATCH /moi` | **application** (jeton) : le profil du candidat · le modifier (prénom, nom, date de naissance, diplôme, temps de révision, heure du rappel, pays) |
| `POST /admin/connexion` | e-mail + mot de passe → code de session (back-office) |
| `GET /admin/moi` · `POST /admin/deconnexion` | le compte connecté · fermer sa session |
| `GET /admin/sessions` · `DELETE /admin/sessions/:id` | les sessions ouvertes · en fermer une à distance |
| `GET /admin/concours` · `GET /admin/concours/:id` | tous les concours (publiés ou non) · la fiche à modifier |
| `POST /admin/concours` · `PATCH` · `DELETE /admin/concours/:id` | créer · modifier (dont `publie`) · supprimer (admin seulement) |
| `POST /admin/concours/:id/profils` · `PATCH` · `DELETE /admin/profils/:id` | les profils |
| `POST /admin/concours/:id/phases` · `PATCH` · `DELETE /admin/phases/:id` | les étapes (avec `profil_ids`) |
| `POST /admin/phases/:id/epreuves` · `PATCH` · `DELETE /admin/epreuves/:id` | les épreuves (avec `matiere_ids`) |
| `POST /admin/concours/:id/pieces` · `PATCH` · `DELETE /admin/pieces/:id` | les pièces du dossier |
| `GET /admin/matieres` | les matières, pour les épreuves |
| `GET` · `POST /admin/concours/:id/communiques` | les communiqués d'un concours (les plus récents d'abord) · en ajouter un |
| `PUT` · `DELETE /admin/communiques/:id` | corriger un communiqué · le supprimer (refusé si l'alerte est partie) |
| `POST /admin/communiques/:id/alerter` | enregistrer l'alerte ; renvoie le nombre de candidats qui suivent le concours |
| `GET /admin/matieres/detail` · `POST /admin/matieres` · `PATCH` · `DELETE /admin/matieres/:id` | les matières avec leurs thèmes, les concours qui les utilisent et le contenu (suppression : admin, refusée si la matière sert) |
| `POST /admin/matieres/:id/themes` · `PATCH` · `DELETE /admin/themes/:id` | les thèmes d'une matière |
| `GET` · `POST /admin/questions` · `GET` · `PATCH` · `DELETE /admin/questions/:id` | les QCM (liste filtrée par `statut`, `matiere_id`, `theme_id`, `q`, `page`) |
| `POST /admin/questions/:id/statut` | changer l'état : `brouillon`, `a_relire`, `publiee`, `retiree` |
| `POST /admin/questions/import` | importer un fichier CSV (`{ csv, essai }`) |
| mêmes routes sous `/admin/exercices` et `/admin/sujets` | exercices (avec import) et sujets de rédaction (sans import) |
| `GET /admin/quiz?type=quiz` (ou `test_niveau`) · `POST /admin/quiz` | les quiz (ou les tests de niveau) · en créer un, en brouillon |
| `GET` · `PATCH` · `DELETE /admin/quiz/:id` | la fiche (questions, matières du concours) · modifier · supprimer (refusé s'il est en ligne) |
| `PUT /admin/quiz/:id/questions` | remplacer la liste des questions, dans l'ordre (`{ question_ids }`) |
| `POST /admin/quiz/:id/tirage` | ajouter des QCM au hasard (`{ repartition: [{ matiere_id, nombre }], difficulte?, seulement_en_ligne? }`) |
| `POST /admin/quiz/:id/statut` | même circuit que les QCM |
| `GET /admin/tableau-de-bord` | inscrits, actifs, ventes (administrateurs), contenu par état, signalements, concours |
| `GET /admin/signalements?etat=a_traiter` · `POST /admin/signalements/:id/traiter` · `/rouvrir` | les erreurs signalées par les candidats |
| `GET /admin/paiements?statut=&q=` | les paiements (recherche par numéro ou référence) — administrateurs seulement, comme tout ce qui suit |
| `POST /admin/paiements/:id/confirmer` · `/rembourse` | confirmer à la main (avec une note) et activer le pass · noter un remboursement (le pass s'arrête) |
| `GET /admin/candidats?q=` · `GET /admin/candidats/:id` · `POST /admin/candidats/:id/pass` | retrouver un candidat · offrir un pass (motif obligatoire) |
| `PATCH /admin/pass/:id` | changer la fin d'un pass (motif obligatoire, gardé dans l'historique) |
| `GET` · `POST /admin/codes-promo` · `PATCH` · `DELETE /admin/codes-promo/:id` | les codes promo (suppression seulement s'il n'a jamais servi) |

Ce que le back-office envoie est vérifié par `api/src/admin/saisie.ts` : chaque table y décrit ses champs une fois
(`api/src/admin/concours.ts`, `api/src/admin/communiques.ts`, `api/src/admin/matieres.ts`, `api/src/admin/contenu.ts`). Un champ inconnu ou mal rempli est refusé avec un message clair.

### Connexion des candidats (code par SMS)

1. `POST /auth/code { "telephone": "01 97 00 00 00" }` : le serveur accepte `0197000000`, `+229…` ou `00229…`, mais seulement
   un numéro béninois à 10 chiffres qui commence par 01. Il répond `{ telephone: "+2290197000000", expire_dans_s: 600, renvoi_dans_s: 60 }`.
2. `POST /auth/verifier { telephone, code }` → `{ jeton, candidat, nouveau }`. L'application garde le jeton (expo-secure-store) et
   l'envoie ensuite à chaque appel : `Authorization: Bearer <jeton>`. Si `nouveau` est vrai, elle montre le profil de départ (A3),
   puis l'enregistre avec `PATCH /moi`.

Règles : un code vaut **10 minutes** et ne sert qu'une fois ; un nouveau code au plus **toutes les 60 secondes** et **5 par heure**
pour un numéro (le prix des SMS) ; **3 codes faux** bloquent le numéro **15 minutes** ; 20 demandes par heure au plus depuis une même
adresse IP (derrière Nginx ou Cloudflare, mettre `TRUST_PROXY=1` dans `api/.env`). La base ne garde que l'empreinte des codes et des
jetons. Une session de l'application dure 60 jours après la dernière ouverture. Les types des réponses sont dans `shared/` :
`ReponseCode`, `ReponseVerification`, `Candidat`, `ProfilSaisie`, `DIPLOMES`.

**Envoi des SMS :** pour l'instant `SMS_FOURNISSEUR=simulation` (valeur par défaut) : **aucun SMS ne part**, le code s'affiche
dans le terminal de l'API (`[SMS simulé] +229… : Pass Concours : ton code est 123456…`). Pour brancher un vrai fournisseur : créer
`api/src/sms/<nom>.ts` sur le modèle de `api/src/sms/simulation.ts`, l'ajouter dans `api/src/sms/index.ts`, puis mettre
`SMS_FOURNISSEUR=<nom>` et ses clés dans `api/.env` (jamais sur GitHub).

> **Alertes :** pour l'instant, `alerter` **enregistre** seulement l'alerte (date, nombre de candidats, qui l'a demandée).
> Aucune notification ni aucun message WhatsApp ne part encore : l'envoi réel arrive en semaine 3 (Expo Notifications, WhatsApp).
> Une alerte ne part qu'une fois par communiqué.

### Le contenu : QCM, exercices et sujets

Tout nouveau contenu est créé en **brouillon**. On l'envoie **à relire**, puis quelqu'un le **met en ligne**
(seulement depuis « à relire » ou « retiré »). Un contenu en ligne ne se supprime pas : on le **retire**.
Une question déjà jouée par des candidats ne se supprime jamais. Un sujet de rédaction ne passe en ligne
qu'avec sa copie modèle et une grille d'au moins 2 critères qui fait 20 points.

**Import CSV** (page « Questions (QCM) », bouton « Importer un fichier » ; un modèle se télécharge sur la page) :
séparateur `;`, tabulation ou `,`, UTF-8 ou fichier Excel. Le fichier est d'abord vérifié, ligne par ligne ;
s'il y a une seule erreur, rien n'est importé. Les lignes importées arrivent **à relire**, les thèmes inconnus
sont créés. 500 lignes et 2 Mo au plus par fichier.

| Contenu | Colonnes (l'ordre n'importe pas) |
|---|---|
| QCM | `matiere`, `theme`, `question`, `reponse_1` … `reponse_4` (la 4ᵉ peut rester vide), `bonne_reponse` (1–4 ou A–D), `explication`, `source`, `difficulte` (1–3 ou facile / moyen / difficile), `gratuite` (oui / non) |
| Exercices | `matiere`, `theme`, `enonce`, `correction`, `resultat`, `source`, `difficulte`, `gratuit` |

### Les quiz et les tests de niveau

Page « Quiz et tests de niveau » du back-office. Les deux sont faits de QCM déjà saisis dans « Questions (QCM) » :
une question sert dans plusieurs quiz, et une correction se voit partout.

- **Quiz** : une série courte pour s'entraîner, d'une matière ou de plusieurs, avec ou sans chronomètre.
  On peut retirer des points par mauvaise réponse (ex. −0,25) ; « Passer » ne coûte rien.
- **Test de niveau** : le test que le candidat passe au début (souvent 20 questions sur les matières de son concours).
  L'application lui donne un niveau par matière selon le % de bonnes réponses : par défaut « À renforcer » (0 %),
  « Moyen » (50 %), « Bon » (75 %), à régler pour chaque test. Un test par concours au plus, et un test **général**
  (sans concours) pour les concours qui n'ont pas le leur. Le bouton « Répartir 20 questions selon le concours »
  prend les matières des épreuves écrites du concours.
- Les questions s'ajoutent **au hasard** (une matière et un nombre, un niveau si besoin) ou **à la main** (recherche),
  et se rangent avec ↑ ↓.
- Pour être **en ligne** : passer par « À relire », avoir au moins 5 questions (10 pour un test de niveau), et que
  toutes ses questions soient elles-mêmes en ligne. Une question utilisée dans un quiz ne se supprime pas.
- Un concours qui a un test de niveau ou un quiz ne se supprime pas. `npm run seed` les garde : ils restent liés au
  concours réécrit.

**Le contenu de départ** (`npm run seed:contenu`, fichiers dans `api/db/contenu/`) : 142 QCM écrits pour Pass Concours
(aucun n'est copié d'une autre application ni d'un livre d'annales), avec une explication pour chacun, dans 12 matières
(culture générale, français, mathématiques, tests psychotechniques, comptabilité, anglais, histoire, foresterie,
droit constitutionnel et administratif, droit pénal général, procédure pénale, procédure civile), 16 quiz et 7 tests
de niveau (général, Douanes, Police républicaine, Justice, Eaux-Forêts-Chasse, Forces armées rang et officiers). Tout arrive **à relire** : rien n'est en ligne tant
que l'équipe ne l'a pas relu. On peut relancer la commande sans risque : ce qui existe déjà est gardé tel quel.

### Le suivi : tableau de bord, signalements, paiements, codes promo

- **Tableau de bord** (la page d'accueil) : inscrits, actifs sur 7 jours, contenu par état, ce qui attend l'équipe
  (à relire, erreurs signalées, paiements en attente) et, pour chaque concours publié, les candidats qui le suivent,
  les QCM en ligne de ses matières et s'il a son test de niveau. Les ventes ne s'affichent que pour un administrateur.
- **Signalements** : les erreurs signalées par les candidats, les plus anciennes d'abord (objectif : 48 h). « Ouvrir la
  question » mène au QCM pour le corriger ; « Marquer traité » garde qui l'a traité et ce qui a été fait. Le numéro du
  candidat est masqué.
- **Paiements et pass** (administrateurs) : un pass s'active tout seul quand le prestataire confirme le paiement.
  Si un candidat a payé et que rien n'arrive, vérifie sur le tableau de bord du prestataire, puis « Confirmer à la main »
  avec une note. L'onglet Candidats retrouve un candidat par son numéro, montre ses pass et paiements, et permet
  d'offrir un pass ou d'en changer la fin, toujours avec un motif.
- **Codes promo** (administrateurs) : réduction en % ou en FCFA, pour un concours ou tous, limite d'utilisations et date
  de fin. Un code qui a déjà servi ne change plus de nom et ne se supprime pas : on le désactive.
- Les épreuves blanches n'ont pas de page : comme le prévoit le cahier des charges, l'application les fabrique à partir
  des épreuves de chaque concours et du contenu en ligne.

### Les tests automatiques

Ils effacent et remplissent une base à part, dont le nom doit contenir « test » :
```bash
psql -U postgres -c "CREATE DATABASE passconcours_test"
TEST_DATABASE_URL="postgresql://postgres:MOT_DE_PASSE@localhost:5432/passconcours_test" npm test -w api
```

## Étape 4 — Lancer le back-office

> **Raccourci :** dans un terminal Git Bash, à la racine du projet, lance `./lancer-admin.sh`. Il démarre PostgreSQL
> (s'il est installé dans `%USERPROFILE%\pgsql`), puis l'API et l'admin dans ce même terminal (lignes `[api]` et
> `[admin]`), et ouvre http://localhost:5173. **Ctrl+C** arrête l'API et l'admin.

1. Crée ton compte (une seule fois). Le mot de passe est demandé au clavier et ne s'affiche pas :
   ```bash
   npm run admin:creer -- ton@email.com "Ton nom" admin
   ```
2. Dans un **deuxième** terminal (laisse l'API tourner) :
   ```bash
   cp admin/.env.example admin/.env
   npm run admin
   ```
3. Ouvre l'adresse affichée (souvent http://localhost:5173), connecte-toi → menu Concours → clique sur un concours.

### Les comptes de l'équipe

| Commande | Effet |
|---|---|
| `npm run admin:creer -- e-mail "Nom" admin` | crée un compte administrateur (tout, y compris les sessions des autres) |
| `npm run admin:creer -- e-mail "Nom"` | crée un compte rédacteur (le contenu) |
| la même commande sur un compte existant | change son mot de passe et ferme toutes ses sessions |
| `npm run admin:deconnecter -- e-mail` | déconnecte la personne partout, tout de suite |
| `npm run admin:deconnecter -- e-mail --bloquer` | déconnecte et bloque le compte |

Chaque connexion crée une ligne dans la table `sessions` ; la base ne garde que l'empreinte du code, jamais le code.
Une session se ferme après 7 jours sans activité. Toutes les routes `/admin/*` l'exigent, sauf `/admin/connexion`.

## Étape 5 — Lancer l'application sur ton téléphone

1. Ton téléphone et ton ordinateur doivent être sur le **même Wi-Fi**.
2. Trouve l'adresse IP de ton ordinateur (`ipconfig` sur Windows, `ip a` sur Linux), par exemple `192.168.1.20`.
3. Copie `mobile/.env.example` en `mobile/.env` et mets : `EXPO_PUBLIC_API_URL=http://192.168.1.20:3000`
4. Dans un **troisième** terminal :
   ```bash
   npm run mobile
   ```
5. Scanne le QR code avec **Expo Go** → tu vois la liste des concours du Bénin.

---

## Ordre de travail conseillé (8 semaines)

| Semaines | Quoi | Pourquoi |
|---|---|---|
| 1 | Ce qui est ici + mettre le projet sur GitHub | Une base qui marche, sauvegardée |
| 2–3 | **API + back-office** : ajouter / modifier un concours, un communiqué, une question (QCM), un sujet | L'équipe commence à écrire les questions tout de suite |
| 3 | Connexion par code SMS (API + écran Connexion) | Chaque candidat a son compte |
| 4–5 | **Application** : navigation (expo-router), fiche du concours, mon dossier, réviser (QCM) | Les écrans A1 à A11 des maquettes |
| 5 | Hors connexion : télécharger les questions dans **expo-sqlite** | Réviser sans internet |
| 6 | Épreuves blanches + résultats + progrès | Écrans A13 à A16 |
| 7 | Paiement FedaPay ou Kkiapay + pass, notifications | Écran A17, alertes |
| 8 | Tests avec 10 candidats, corrections, mise en ligne (EAS Build → Play Store), site web | Lancement |

Règle : **une petite fonctionnalité à la fois**, testée, puis `git commit`.

## Où trouver quoi

- Les maquettes de tous les écrans : le fichier des maquettes Pass Concours (Claude). Le back-office suit les maquettes B1 à B9
  (couleurs, polices Inter et Space Grotesk dans `admin/public/polices`).
- Le cahier des charges complet : le document « cahier des charges complet ».
- Ajouter un concours : copier un fichier de `api/db/seeds/`, le remplir, puis `npm run seed -- nom-du-fichier`.
