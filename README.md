# Impression Queue — Station Creality K2 Combo

Application web de gestion de file d'attente pour une imprimante 3D partagée.
Permet aux utilisateurs de soumettre des demandes d'impression et au propriétaire
de l'imprimante de les valider, suivre et facturer.

## Fonctionnalités

- 📋 **File d'attente publique** : statuts, positions et délais estimés. Les détails et les fichiers d'une demande sont accessibles à son auteur et au propriétaire de l'atelier en mode cloud.
- 🎨 **Multi-couleurs** : support du système CFS du K2 Combo (jusqu'à 4 couleurs ordonnées)
- 🔐 **Connexion Google requise** pour soumettre une demande et accéder à « Mes demandes » (filtrage automatique par compte). La file d'attente reste visible publiquement. *Si Firebase n'est pas configuré, l'app reste totalement ouverte (mode local).*
- 🔒 **Administration** : ouverte automatiquement au compte Google propriétaire (`VITE_ADMIN_EMAILS`, vérifié aussi par les règles Firestore) ; protégée par PIN en mode local. Onglets Demandes, Imprimante, Stock, Galerie, Historique et Réglages
- 💶 **Estimation automatique du prix** : si un fichier STL ou 3MF est joint, le volume est calculé côté client et le prix estimé selon les tarifs admin
- 🧪 **Choix du matériau** (PLA ou PETG) : la densité réelle affine l'estimation du poids/prix
- 📦 **Aperçu 3D** du STL/3MF directement dans la carte (Three.js, chargé à la demande)
- ⏳ **Progression d'impression** en temps réel (barre + temps restant estimé) pendant l'impression
- 🗓️ **Planning estimé** : date de passage prévisionnelle de chaque demande validée
- 🧵 **Gestion des bobines** : suivi du stock de filament par couleur/matériau avec alerte de stock bas
- 💾 **Fichiers gratuits dans Firestore (chunks)** : les STL/3MF joints (jusqu'à 10 Mo) sont découpés en morceaux < 1 Mio hors du document de la file — 100 % gratuit, sans Firebase Storage payant, et plus aucune disparition de données
- 🔔 **Notifications webhook** : Discord / Slack à chaque nouvelle demande
- ☁️ **Synchronisation cloud** (optionnelle) : Firebase Auth (Google) + Firestore pour partager la file entre plusieurs utilisateurs en temps réel
- 💾 **Mode hors-ligne** : si Firebase n'est pas configuré, l'app fonctionne en mode local (localStorage)

## Architecture

```
api/                         Fonctions Vercel : notify (push, Discord/Slack) et quote (devis officiels)
firestore.rules              Contrôle d'accès et validation des données
public/                      Service worker et icônes de l'application installable
scripts/                     Relais K2 et lancement des tests de règles
tests/rules/                 Tests des règles Firestore
src/
├── main.jsx                 Bootstrap React
├── PrintQueueApp.jsx        Orchestrateur : navigation, fenêtres et actions
├── index.css                Tailwind, polices et styles communs
├── constants/               Statuts, couleurs de filament
├── firebase/                Initialisation de Firebase (variables Vite)
├── hooks/                   Connexion, demandes, stock, toasts…
├── lib/                     Logique métier (prix, planning, lecture des fichiers, devis…)
│   ├── storage.js           Choix du stockage : Firestore ou localStorage
│   └── storage/             Implémentations par domaine
└── components/
    ├── ui/                  Éléments de base (Modal, Toast, Field…)
    ├── layout/              En-tête, navigation, pied de page
    ├── auth/                Connexion et notifications
    ├── request/             Cartes et détails d'une demande
    ├── forms/               Nouvelle demande
    ├── modals/              Fenêtres
    ├── admin/               Blocs de l'administration
    └── views/               Pages
```

`PrintQueueApp` relie les hooks aux pages, chargées à la demande. La logique
métier est isolée dans `lib/`, et `storage.js` choisit le stockage : les
composants n'écrivent pas eux-mêmes dans Firestore.

## Installation locale

Utilise la version de Node indiquée dans [`.nvmrc`](.nvmrc), la même que dans la CI.

```bash
npm ci
npm run dev
```

L'app démarre sur `http://localhost:5173`. **Sans Firebase configuré**, elle
fonctionne en mode local : les données sont stockées dans le `localStorage` du
navigateur (mono-utilisateur).

## Installer l’application sur mobile

- **Android** — Ouvre le site dans Chrome, puis choisis **Installer l’application** ou **Ajouter à l’écran d’accueil** dans le menu.
- **iPhone** — Ouvre **Mes demandes** dans Safari. Dans **Partager**, choisis **Sur l’écran d’accueil** et confirme.

L'application installée ouvre **Mes demandes**. Sur les appareils compatibles, le même raccourci est disponible en appuyant longuement sur l’icône. En l’absence de réseau, l’application affiche une page de reconnexion. Le service worker met en cache cette page publique et les demandes restent accessibles en ligne.

### Notifications push

Une fois connecté, la cloche affiche le dernier statut utile de chaque demande et le dernier message s’il vient du propriétaire. Ces informations restent accessibles si le site était fermé au moment du changement. L’état de lecture est enregistré par compte dans le navigateur.

Dans **Mes demandes**, tu peux aussi activer les notifications push sur chaque appareil. Les devis, les démarrages, les pièces prêtes, les refus et les retraits peuvent déclencher un push même si le site est fermé. Sur iPhone et iPad, utilise l’application ajoutée à l’écran d’accueil et iOS ou iPadOS 16.4 ou ultérieur.

Dans l’administration, **Notifications** affiche le dernier résultat d’envoi par événement et par canal. Le bouton **Réessayer** relance uniquement un envoi échoué dont le statut de la demande est toujours d’actualité. L’acceptation par le service push indique que le fournisseur a pris en charge l’envoi. Publie les règles Firestore de cette version pour activer le suivi.

Pour activer l’envoi en production, génère une paire de clés avec `npx web-push generate-vapid-keys`. Dans Vercel, renseigne `VITE_WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY` et `WEB_PUSH_SUBJECT` (par exemple `mailto:ton.adresse@example.org`). Publie les règles Firestore puis redéploie. Conserve la même paire entre les déploiements pour que les abonnements existants restent valides.

## Suivi de la K2 dans l’admin

Sur l’ordinateur qui affiche l’admin et qui peut joindre la K2, lance le relais depuis le dossier du projet. Remplace l’adresse d’exemple par l’IP locale de ton imprimante.

```powershell
npm run printer:bridge -- http://192.168.1.42:4408
```

Le port `4408` est celui de Fluidd sur la K2 d’origine. Il relaie les routes Moonraker. Si tu as déjà configuré un autre port pour Moonraker, utilise cette adresse. Pour un Moonraker authentifié, définis `MOONRAKER_API_KEY` dans l’environnement local du relais.

Dans **Admin → Suivi de la K2**, clique sur **Activer le suivi** et accorde l’accès local si le navigateur le demande. Laisse la commande ouverte pendant le suivi. L’adresse de production est autorisée par défaut. Pour tester avec Vite ou un domaine personnalisé, ajoute l’origine exacte de l’app en dernier argument, par exemple `http://localhost:5174`. Une origine comprend le protocole, le domaine et, si nécessaire, le port.

La carte affiche le fichier et le pourcentage remontés par Moonraker pendant l’impression ou la pause. L’admin garde l’estimation par demande, y compris si la K2 est hors ligne. Le relais écoute sur l’ordinateur local et lit le statut Moonraker. Les mesures restent sur le réseau local.

### Webcam

Redémarre le relais et copie le **code webcam** affiché dans le terminal. Dans **Admin → Suivi de la K2 → Webcam de la K2**, saisis ce code puis clique sur **Afficher le direct**. Le code est renouvelé au redémarrage du relais. L’admin le garde tant que l’onglet du navigateur reste ouvert. Le navigateur coupe le direct quand l’onglet est masqué ou quand tu quittes l’admin.

La K2 diffuse sa caméra en **WebRTC** (vidéo H.264). Le relais transmet seulement la négociation à `http://ADRESSE-DE-LA-K2:8000/call/webrtc_local`, puis la vidéo va directement de l’imprimante au navigateur. Le PC qui affiche l’admin doit donc être sur le même réseau que la K2. Si ta caméra utilise une autre adresse, définis-la avant de démarrer le relais.

```powershell
$env:K2_WEBRTC_URL = 'http://192.168.1.42:8000/call/webrtc_local'
npm.cmd run printer:bridge -- http://192.168.1.42:4408
```

Chrome masque l’adresse locale du PC dans la négociation. Le relais la remplace par l’adresse du PC sur le réseau de la K2, sinon l’imprimante ne saurait pas où envoyer la vidéo. Le navigateur envoie le code au relais dans un en-tête d’autorisation, et le relais réserve la caméra à l’origine du site configurée. Le terminal du relais affiche chaque étape et la cause d’un échec.

## Promotions

Dans **Paramètres → Promotions**, ajoute autant de périodes que nécessaire et choisis le type de remise de chacune. En cas de chevauchement, l’offre éligible qui réduit le plus le prix s’applique une fois. Les nouvelles estimations et les nouveaux devis utilisent cette règle. Les anciennes offres restent compatibles et les devis déjà envoyés conservent leur remise enregistrée.

Les offres actives s’affichent sur l’accueil, dans **Tarifs** et dans **Nouvelle demande**. Lorsqu’une remise s’applique, le prix initial est barré à côté du montant remisé. Dans **Tarifs**, ajuste le nombre d’exemplaires pour voir le prix d’un lot.

## Journal d’audit des statuts

Dans **Admin**, ouvre **Historique des statuts** sur une demande. Le journal affiche le statut précédent, le nouveau statut, le compte qui a effectué le changement et l’heure du serveur. L’accès au journal est réservé à l’admin. Le mode local indique le rôle propriétaire et utilise l’heure de l’ordinateur.

Le journal commence aux prochains changements effectués après la mise en service. Les changements passés ne sont pas reconstruits. Publie les nouvelles règles Firestore et le site dans la même mise en production, puis recharge les onglets ouverts. Les règles exigent que le changement de statut et son entrée de journal soient enregistrés ensemble.

## Retour sur impression

Une fois la demande marquée **Récupéré**, le demandeur connecté peut laisser ou modifier sa note sur cinq et son commentaire dans **Mes demandes → Retour sur l’impression**. Le commentaire est facultatif. Le propriétaire du site peut le lire depuis **Admin → Historique → Voir le retour**.

Le retour reste privé entre le demandeur et le propriétaire du site. Il est supprimé avec la demande. Publie les règles Firestore avant de déployer cette fonctionnalité.

## Statistiques propriétaire

Dans **Admin → Statistiques**, choisis une période avec **Du** et **Au**. Les deux dates sont incluses et chaque borne peut rester vide. Le graphique présente jusqu’aux six derniers mois de la période.

- Les heures et le filament sont comptés à la fin de chaque impression ou tentative échouée. Les valeurs mesurées priment sur les estimations. Pour les anciennes impressions sans date de fin, la date de la demande sert de repère.
- Le délai moyen va de la création de la demande à sa fin, calculé sur les impressions dont les deux dates sont connues.
- Les encaissements sont comptés à la date du paiement. Les anciens paiements sans date figurent dans le total toutes dates. Le reste à encaisser porte sur les impressions terminées de la période.

Dans **Admin → Historique**, choisis les dates de début et de fin, puis **Exporter le CSV**. Le filtre regarde la fin d’impression et utilise la date de demande en l’absence de fin enregistrée. Les totaux reflètent l’état actuel des paiements pour les pièces terminées de la période. Le CSV reprend les lignes filtrées, avec les montants encaissés et à régler.
## Annuler sa demande

Dans « Mes demandes », le demandeur peut **annuler une demande tant qu'elle est en attente, en devis ou validée (pas encore lancée)** (lien « Annuler ma demande », avec confirmation). Cela lui permet de renoncer s'il n'est pas d'accord avec le prix annoncé. Elle passe au statut « Annulée par le demandeur » et reste visible dans l'historique du propriétaire, qui peut la supprimer. La règle est vérifiée côté Firestore : une fois la demande lancée, l'annulation est refusée et l'app l'indique. Après une modification de `firestore.rules`, pense à **republier les règles** dans la console Firebase.

## Modifier sa demande

En mode cloud, **Modifier la demande** dans « Mes demandes » permet de remplacer ou retirer un fichier, de corriger le lien, la quantité ou les couleurs, jusqu'au lancement de l’impression. Changer le modèle, la quantité ou la configuration multicolore remet la demande en attente de validation pour établir un nouveau devis. Une autre teinte monochrome conserve le devis en cours. Les modifications sont vérifiées par [les règles Firestore](firestore.rules).

## Demander à nouveau une pièce

Dans « Mes demandes », les devis à valider et les pièces prêtes à récupérer apparaissent en premier. Une pièce terminée ou récupérée propose **Demander à nouveau**. Le formulaire reprend le modèle et les réglages de la demande d'origine. Vérifie la quantité et les détails avant l'envoi. La nouvelle demande suit son propre cycle de devis et de paiement.

## Demander une précision

En mode cloud, **Demander une précision** ouvre la discussion depuis une demande dans l'admin. L'auteur retrouve le message et peut répondre dans **Mes demandes**. Les réponses des demandeurs remontent dans l'admin. Le fil reste accessible à l'auteur et au propriétaire de l'imprimante. Publie les [règles Firestore](firestore.rules) avec cette version pour activer le fil.

## Décompte automatique du filament

Les nouveaux choix de matériau sont le PLA et le PETG. Lors d’un réassort, un ajout du même matériau et de la même couleur augmente le poids total et le poids restant de l’entrée de stock. Pour clôturer, termine l’impression avec ou sans décompte, puis choisis **Clore la demande** à la remise de la pièce.

Quand le propriétaire passe une demande à **Terminé** (et qu'au moins une bobine existe), une fenêtre lui demande quelle bobine a servi et combien de grammes. Le stock est mis à jour et l'alerte de stock bas s'applique.

- Les demandeurs n'ont rien à renseigner : la plupart envoient juste un lien. Le poids est donc **saisi par le propriétaire** (slicer ou écran de l'imprimante). Il est prérempli seulement si une estimation existe (G-code ou STL).
- La bobine est pré-sélectionnée d'après la couleur demandée (même matériau en priorité) ; multi-couleurs : une ligne par couleur.
- Tout est optionnel : « Terminer sans décompter » est toujours possible.
- La consommation enregistrée s'affiche (propriétaire uniquement) sur la carte de la demande, par ex. « 20 g · PLA noir ».
- Si on remet ensuite la demande en file, le filament est **restitué** à la bobine (`filamentUsed` mémorise ce qui a été retiré).

### Photo de la pièce terminée

Quand tu marques une pièce prête dans **Admin**, tu peux ajouter une photo, avec ou sans décompte du filament. Le demandeur peut l’ouvrir dans **Mes demandes**, y compris après le retrait. La photo est réservée à l’admin et au compte lié à la demande. Elle est enregistrée avec le statut de fin et retirée si la pièce est remise en file. Publie les nouvelles règles Firestore pour activer le partage.

### Échec d’impression

Dans **Admin → En impression**, choisis **Impression échouée**. Tu peux noter le filament consommé avec ou sans bobine associée, ou laisser le poids inconnu. La même demande reprend sa place dans la file avec son devis. L’historique des échecs est visible dans l’admin. Le filament d’une tentative échouée reste décompté, y compris si l’impression suivante est annulée ou remise en file.

### Pause de la file

Dans **Admin → Mettre la file en pause**, choisis une date et une heure de reprise. L’impression en cours continue et les créneaux estimés des pièces suivantes se décalent automatiquement. La date de reprise est visible dans la file publique et la pause prend fin à l’heure prévue, ou plus tôt via **Reprendre maintenant**.

Dans **Admin → En file d’attente**, saisis la poignée d’une pièce et dépose-la au-dessus ou au-dessous d’une autre. Les flèches permettent aussi de déplacer une pièce d’une place. Le nouvel ordre recalcule les délais visibles dans la file publique et dans **Mes demandes**, y compris pendant une pause.

Le bouton **Marquer comme urgente** ajoute un badge à la pièce dans l’admin et dans la file publique. Le glisser-déposer permet de choisir sa place. **Retirer l’urgence** enlève le badge.
## Tests

```bash
npm test          # une exécution (Vitest)
npm run test:watch
```

Couvrent la logique métier pure : estimation de prix (volume et G-code), lecture des G-code, parser STL, planning, stock de bobines (suggestion, décompte, restitution), messages Discord/Slack et la route `api/notify` (jeton invalide, demande d'un autre, rejeu, contenu fourni par le client…). Le parser 3MF (qui demande un DOM) n'est pas testé automatiquement.
### Tests des règles Firestore

```bash
npm run test:rules
```

Les tests de [`tests/rules`](tests/rules/firestore.rules.test.js) vérifient `firestore.rules` contre l'émulateur Firestore (port 8189). Le script utilise la version de Firebase CLI épinglée dans `package.json` et installée par `npm ci`. **Java 21 minimum** (`winget install Microsoft.OpenJDK.21` sous Windows). L’émulateur est téléchargé au premier lancement. Si tu changes ton email dans `isAdmin()`, mets à jour `ADMIN_EMAIL` en tête du fichier de test. Ces tests se lancent avec `npm run test:rules`.
La commande utilise une locale Java anglaise pour l'émulateur. Certaines versions de l'émulateur ne peuvent pas formater des refus d'accès avec une locale française et bloquent la réponse.

### Intégration continue

Le workflow [.github/workflows/ci.yml](.github/workflows/ci.yml) tourne à chaque push sur `main` et chaque pull request : lint, tests unitaires et build (job « Lint, tests, build »), et tests des règles Firestore dans l'émulateur (job « Règles Firestore »). Résultats dans l'onglet **Actions** du dépôt. Pour bloquer les merges en cas d'échec : Settings → Branches → règle sur `main` → « Require status checks to pass ».

## Configurer Firebase (synchronisation cloud)

1. **Créer un projet Firebase**
   - Va sur [console.firebase.google.com](https://console.firebase.google.com/)
   - Clique sur « Ajouter un projet » → donne-lui un nom
   - Désactive Google Analytics si tu veux (pas requis)

2. **Activer Authentication**
   - Sidebar → « Authentication » → « Get started »
   - Onglet « Sign-in method » → active **Google**
   - Renseigne ton email d'assistance

3. **Activer Firestore Database**
   - Sidebar → « Firestore Database » → « Create database »
   - Choisis « Start in production mode » + la région la plus proche (`eur3` pour la France)
   - Une fois créée, va dans l'onglet « Rules » et colle **tout le contenu de [`firestore.rules`](firestore.rules)**, puis « Publier ».
     Remplace l'email dans `isAdmin()` par le tien (même valeur que `VITE_ADMIN_EMAILS`).

     Modèle de sécurité :

     | Collection | Lecture | Écriture |
     |------------|---------|----------|
     | `publicQueue/{id}` | publique | synchronisation avec la demande correspondante, selon les droits de son auteur ou du propriétaire |
     | `requests/{id}` | auteur et propriétaire | création pour soi, annulation et réponse au devis pour l'auteur ; gestion complète pour le propriétaire |
     | `spools`, `config/adminActivity` | propriétaire | propriétaire |
     | `config/public` (tarifs) | publique | propriétaire |
     | `privateFiles/{id}` et fragments | auteur et propriétaire | création pour soi, modification et suppression réservées au propriétaire |
     | `files/{id}` et fragments historiques | propriétaire, puis auteur si le fichier peut lui être attribué | propriétaire |
     | `publicReviews/{id}` (avis de l'accueil) | publique | publication automatique par l'auteur avec son avis (ou par le propriétaire) : la note, et le commentaire seulement si l'auteur l'accepte ; retrait par l'auteur ou le propriétaire |
     | `gallery/{id}`, `galleryPhotos/{id}` | publique | propriétaire |
     | `users/{uid}` | soi-même ou propriétaire | soi-même |
     | `queue/main` (ancien format) | propriétaire | suppression par le propriétaire après la migration |

   > ⚠️ **Migration depuis l'ancien format** (document unique `queue/main`) : après avoir publié les règles et déployé cette version, **connecte-toi une première fois avec le compte propriétaire**. Les demandes, bobines et tarifs sont alors copiés automatiquement vers les nouvelles collections (opération unique, marqueur `config/migration`). Tant que ce n'est pas fait, les autres utilisateurs voient une file vide. L'ancien document n'est pas modifié. Une fois la migration vérifiée, supprime-le depuis **Administration → Réglages** (il contient l'ancien PIN en clair).
   >
   > **Mise à jour d'une installation existante** : publie les nouvelles règles avec cette version du site et de l’API de notification. La première connexion du propriétaire recrée les fiches publiques et attribue à leur auteur les anciennes pièces jointes qui correspondent à une seule demande. Les fichiers sans auteur identifiable restent accessibles au propriétaire. Les liens externes conservent les permissions de leur hébergeur.
   > 💡 **100 % gratuit, sans carte bancaire** : tout passe par Firestore (plan
   > Spark). Pas besoin de Firebase Storage (qui exige le plan payant Blaze). Les
   > fichiers joints sont découpés en morceaux < 1 Mio dans la collection `privateFiles`,
   > ce qui garde le document de la file minuscule — c'est ce qui empêche
   > définitivement les données de « disparaître ».

4. **Récupérer la config**
   - Paramètres du projet (engrenage) → « Vos applications » → icône `</>` (Web)
   - Donne un surnom à l'app → « Enregistrer l'application »
   - Copie l'objet `firebaseConfig` qui s'affiche

5. **Créer `.env.local`** à la racine du projet :
   ```env
   # Firebase
   VITE_FIREBASE_API_KEY=AIza…
   VITE_FIREBASE_AUTH_DOMAIN=ton-projet.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=ton-projet
   VITE_FIREBASE_STORAGE_BUCKET=ton-projet.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
   VITE_FIREBASE_APP_ID=1:123456789:web:abc…

   # Liste des emails propriétaires (CSV) : leur compte Google ouvre l'administration.
   # Le PIN ne sert qu'en mode local, sans Firebase.
   VITE_ADMIN_EMAILS=colin42660@gmail.com

   ```

6. **Redémarre** `npm run dev`. Le footer doit afficher « SYNC CLOUD » au lieu de « STOCKAGE LOCAL ».

> 💡 Si tu modifies ces variables, redémarre Vite : il ne recharge pas les `.env` à chaud.

## Déployer sur Vercel (gratuit)

1. **Pousser le code sur GitHub** (repo public ou privé)
2. Va sur [vercel.com](https://vercel.com/) → « Add New… » → « Project »
3. Importe le repo GitHub → Vercel détecte Vite, utilise Node 24.x et installe les dépendances avec `npm ci`
4. **Variables d'environnement** : avant de cliquer « Deploy », ajoute toutes les `VITE_FIREBASE_*` de ton `.env.local`
5. Clique « Deploy » → ~1 minute plus tard, l'app est en ligne
6. Retourne dans la **console Firebase → Authentication → Settings → Authorized domains** et ajoute le domaine Vercel (`ton-app.vercel.app`), sinon le sign-in échouera.

Chaque `git push` redéploie automatiquement.

Les en-têtes de sécurité (anti-iframe, `nosniff`, politique de contenu, permissions) sont définis dans [`vercel.json`](vercel.json).

## Estimation du prix

L'estimation est calculée **uniquement si l'utilisateur joint un fichier STL, 3MF ou G-code**.
Le parser lit le volume du mesh côté client, puis :

```
poids   = volume × densité × (coque + (1 − coque) × infill)
durée   = volume / vitesse
prix    = (poids/1000 × €filament) + (durée × €machine)
total   = prix × (1 + marge)
```

Tous les paramètres sont configurables par le propriétaire dans **Paramètres → Tarifs** :

| Paramètre | Défaut | Description |
|-----------|--------|-------------|
| `filamentPricePerKg` | 25 € | Prix du kg de filament |
| `machineHourlyRate` | 1.50 € | Tarif horaire machine (élec + amortissement) |
| `defaultInfill` | 0.20 | Remplissage moyen (0 à 1) |
| `defaultDensity` | 1.24 g/cm³ | Densité (PLA ≈ 1.24, PETG ≈ 1.27) |
| `speedCm3PerHour` | 12 | Débit estimé (cm³/h) |
| `margin` | 0 | Marge appliquée (0 à 1) |

### Grille tarifaire publique et saisie manuelle

La page **Tarifs** est accessible depuis l'accueil et la navigation, même sans être connecté. Choisis un matériau pour voir son tarif filament (€/kg), le tarif machine (€/h) et quatre exemples de prix. Dans **Paramètres → Tarifs**, le propriétaire peut définir un prix au kilo par matériau. Un champ vide reprend le tarif filament général. Les tarifs sont affichés **marge incluse** et servent aux estimations et aux devis calculés.

Dans **Nouvelle demande**, les couleurs en stock suivent le matériau sélectionné. Une teinte peut aussi être demandée via **Autres couleurs sur demande**. La disponibilité indique la présence de filament et ne réserve pas de quantité. En mode cloud, le catalogue est initialisé quand le propriétaire se connecte et reste synchronisé avec les mises à jour des bobines dans l'application.

Comme la plupart des demandes sont un simple lien, le formulaire ne demande ni poids ni durée : le demandeur n'a rien à calculer, le prix est annoncé à la validation (voir ci-dessous). Une estimation indicative n'apparaît que si un fichier est joint. Priorité des sources : G-code > volume du STL.

### Prix annoncé à la validation

Quand le propriétaire clique sur **ACCEPTER**, une fenêtre lui demande le **poids total (g)** et la **durée totale (h)** lus dans son slicer (préremplis si une estimation existe). Elle affiche le coût du filament, celui du temps machine, le total et l'ajustement éventuel (« Ajuster le total »). Le demandeur retrouve le même détail dans « Mes demandes » pour les nouveaux devis.

**Importer un G-code ou un 3MF** permet de remplir le poids et la durée depuis un fichier préparé pour toute la demande. Les valeurs restent modifiables. Pour un 3MF exporté après découpage, l’application lit les mesures par plateau ou les retrouve dans le G-code intégré. Une mesure préremplit le total si elle est disponible pour tous les plateaux. Si le 3MF dépasse 256 Mo, importe le G-code directement.

Pour le G-code, le détail par filament et la purge s'affichent lorsque les données sont disponibles. La purge lue ou estimée depuis les blocs balisés est informative et ne s'ajoute pas au poids total. Les fichiers importés dans le devis sont lus sur l’appareil.

Workflow du devis :

1. Pour un devis payant, indique la date à laquelle la pièce sera prête au plus tard. **« Envoyer le devis »** enregistre `estimate.source = 'quote'` et passe la demande au statut **`quoted`** (« Devis envoyé · réponse attendue »), avant son entrée dans la file. « Valider sans prix » ou un prix de **0 €** met la demande directement en file.
2. Dans « Mes demandes », le demandeur voit le total, la date annoncée et les modalités de remise en main propre. Il choisit **« Commande avec obligation de paiement »** ou **« Refuser »**.
3. La confirmation horodatée passe la demande à `accepted` (en file). Le refus la passe à `cancelled`. Le PDF du devis reprend les modalités enregistrées avec le devis et la date de confirmation lorsqu’elle est disponible.

Dans « Devis envoyés », chaque devis affiche « sans réponse depuis X j » (en orange après 3 jours) et un bouton **Relancer** pour renvoyer une notification push au demandeur s’il a activé ce canal.

Un devis reste valable **30 jours**. La date limite est affichée dans « Mes demandes ». Passé ce délai, le demandeur peut encore refuser mais plus accepter (vérifié aussi par les règles Firestore), et l'admin propose **Renouveler le devis** à la place de **Relancer**.

Republie `firestore.rules` avant de déployer le parcours payant. Firestore vérifie que la confirmation porte sur le devis en cours et conserve le prix. La réponse au devis exige d'être connecté en mode cloud.

Le lien **Modalités de commande** du pied de page explique le devis et le retrait sur place. `VITE_ORDER_SELLER_NOTICE` et `VITE_ORDER_TERMS` sont des textes publics configurables dans Vercel. Quand ils sont renseignés, ils figurent dans les nouveaux devis payants et restent associés à la version envoyée. Renseigne les mentions et règles applicables une fois le cadre de l’activité confirmé, notamment les éventuels droits de rétractation et leur parcours d’exercice.
### Avec un G-code (estimation précise)

Si l'utilisateur joint un fichier **G-code déjà slicé** (Creality Print, OrcaSlicer, PrusaSlicer, Bambu Studio, Cura), l'app lit le **temps et le poids réels** écrits par le slicer dans les commentaires du fichier, au lieu de les déduire du volume. Seuls le début et la fin du fichier sont lus : un G-code de 100 Mo est analysé instantanément. Le prix devient :

```
prix  = (poids/1000 × €filament) + (durée × €machine)
total = prix × (1 + marge) × quantité
```

Les valeurs du G-code valent pour **un exemplaire** (la quantité les multiplie). En multi-couleurs, le poids par filament est conservé dans la demande (`estimate.perFilament`). Au-delà de 10 Mo, le G-code n'est pas joint mais son estimation est gardée ; l'utilisateur peut ajouter le STL ou un lien.
> ⚠️ L'estimation est **indicative**. Une pièce avec beaucoup de supports, un infill élevé ou des paramètres slicer particuliers peut coûter sensiblement plus.

## Confidentialité avant le lancement

Renseigne ces valeurs publiques dans Vercel pour le build de production, puis redéploie.

| Variable | Valeur attendue |
|---|---|
| `VITE_PRIVACY_CONTROLLER` | Nom complet ou raison sociale du responsable du traitement |
| `VITE_PRIVACY_CONTACT_EMAIL` | Adresse publique pour les demandes liées aux données personnelles |
| `VITE_PRIVACY_RETENTION` | Durées ou critères effectivement appliqués, notamment pour les demandes, fichiers, photos et justificatifs |
| `VITE_PRIVACY_TRANSFERS` | Information sur les transferts hors EEE et les garanties applicables, le cas échéant |

Dans **Admin → Historique → Conservation des données**, clique sur **Vérifier les échéances** lors de tes revues régulières. Publie les règles Firestore de cette version avant d’utiliser les actions de nettoyage.

- Après 90 jours, le nettoyage des demandes récupérées supprime le modèle, le lien, la photo privée et la discussion. Le résumé et le reçu éventuel restent accessibles pendant 12 mois après le retrait. Une demande facturée est gardée 10 ans à compter de la fin de l’année d’émission de la facture.
- Les demandes refusées ou annulées sont signalées après 90 jours sans échange depuis leur clôture. Les demandes en attente ou les devis sans réponse sont signalés pour une vérification manuelle. Si une ancienne demande n’a pas de date de clôture fiable, vérifie-la dans l’historique avant toute suppression.
- Avant de supprimer une demande complète, archive séparément le justificatif que tu dois conserver. La suppression retire aussi la demande des statistiques et de l’export CSV. Une opération interrompue peut être reprise depuis cette section.
- **Admin → Historique → Fichiers inutilisés** liste les pièces jointes qui ne sont plus rattachées à une demande, par exemple après le remplacement d’un modèle. Le rattachement est revérifié juste avant chaque suppression, qui est définitive.
- Pour une demande de retrait d’une photo publique, supprime sa copie dans **Admin → Galerie**. Pour un commentaire public, ouvre le retour de la demande dans **Admin → Historique** et masque l’avis.
- Pour une demande d’accès, de correction ou d’effacement, vérifie l’identité de la personne avant de traiter les données de son compte. Pour une clôture de compte, vérifie séparément le profil `users`, les abonnements `pushSubscriptions` et le compte Firebase Authentication depuis les consoles administratives. Ces éléments sont distincts des dossiers d’impression.

> ⚠️ Toute variable `VITE_*` lue par le code devient publique dans le JavaScript du site. N’y mets jamais de secret, et lis chaque variable par son nom : `{ ...import.meta.env }` les publierait toutes (vérifié par `src/lib/public-env.test.js`).

## Vendeur, conditions de vente et factures

La page **Modalités de commande** affiche les conditions de vente et les mentions légales. Elles sont générées dans `src/lib/terms.js` et copiées dans chaque devis envoyé. Renseigne ces variables dans Vercel, puis redéploie.

| Variable | Valeur attendue |
|---|---|
| `VITE_SELLER_NAME` | Ton nom, tel qu’il apparaît sur les devis et les factures |
| `VITE_SELLER_EMAIL` | Adresse de contact publique |
| `VITE_SELLER_SIRET` | Vide tant qu’il n’y a pas de micro-entreprise |
| `VITE_SELLER_ADDRESS` | Adresse publique, obligatoire avec un SIRET (une domiciliation convient) |
| `VITE_SELLER_PHONE` | Téléphone public, attendu dans les mentions légales avec un SIRET |
| `VITE_SELLER_MEDIATOR` | Médiateur de la consommation, obligatoire avec un SIRET |
| `VITE_SITE_HOST` | Hébergeur affiché dans les mentions légales : nom, adresse et téléphone (Vercel par défaut, sans téléphone) |

- **Sans SIRET** : ventes occasionnelles entre particuliers. Le client reçoit un reçu.
- **Avec SIRET** : les conditions ajoutent la garantie légale de conformité, l’encadré réglementaire de l’article D211-2 (`src/constants/legal-guarantee.js`, à ne pas reformuler) et l’exclusion de la rétractation pour les pièces sur mesure. À l’enregistrement d’un paiement, une facture numérotée est émise (`F-2027-001`…, compteur `config/invoicing`) et figée sur la demande. Le client la télécharge dans **Mes demandes**. La fenêtre de paiement demande l’adresse du client, qu’un particulier peut refuser de donner. La facture reprend aussi la date de la vente, le prix unitaire, le paiement et les conditions de règlement (`PAYMENT_TERMS` dans `src/lib/invoices.js`).
- **Conservation des factures** : une facture émise ne peut plus être modifiée, et sa demande ne peut pas être supprimée avant 10 ans à compter de la fin de l’année d’émission. Les règles Firestore l’imposent : publie-les avec cette version.
- **Livre des recettes** : **Admin → Historique → Livre des recettes** exporte un encaissement par ligne, trié par date de paiement.
- **Droits sur le modèle** : avant un devis payant, le propriétaire indique la licence du modèle dans la fenêtre du devis. Un modèle dont la vente est interdite bloque l’envoi. L’auteur à citer apparaît sur le devis et la facture.

## Devis officiels en mode cloud

Le formulaire conserve une estimation indicative. À l’envoi d’un devis, la route
[api/quote.js](api/quote.js) contrôle le jeton Firebase de l’admin, relit la demande et les tarifs,
puis calcule et enregistre le devis avec le statut, le journal et la file publique.

Avant de déployer ce parcours sur Vercel, crée un compte de service dédié dans le
projet Google Cloud de Firebase, avec le rôle **Cloud Datastore User**.
Renseigne son JSON dans une variable serveur sensible **FIREBASE_QUOTE_SERVICE_ACCOUNT**
sur Vercel, sans préfixe public. L’ID du projet doit correspondre à
VITE_FIREBASE_PROJECT_ID. VITE_ADMIN_EMAILS reste la liste des comptes vérifiés
autorisés à envoyer un devis. Le mode local calcule ses devis sur l’appareil.

Publie les nouvelles règles Firestore avec le déploiement. Elles protègent le
devis officiel des écritures directes du navigateur et conservent la lecture des
anciens devis.

## Notifications Discord/Slack en mode cloud (Vercel)

En mode cloud, l'URL du webhook reste **secrète côté serveur**. La route [`api/notify.js`](api/notify.js) vérifie le jeton Firebase et la demande avant d’envoyer un libellé générique et un lien vers l’administration. Le lien utilise `APP_URL` si elle est renseignée, puis le domaine de production fourni par Vercel. Pour ce projet, le domaine par défaut est `impression-3d.vercel.app`.

1. Vercel → ton projet → Settings → Environment Variables
2. Ajoute `WEBHOOK_URL` = l'URL Discord/Slack (**sans** préfixe `VITE_`, jamais exposée dans le bundle). Cocher Production.
   Si une ancienne URL a été configurée sous `VITE_DEFAULT_WEBHOOK_URL`, révoque-la chez le fournisseur, retire l’ancienne variable et redéploie avec la nouvelle URL côté serveur.
3. Redéploie (Deployments → ⋯ → Redeploy).

La même route gère aussi le devis (mode cloud) :

| Événement | Qui l'envoie | Effet |
|---|---|---|
| `quote_sent` | le propriétaire, en envoyant un prix | **push** vers « Mes demandes » |
| `quote_answered` | le demandeur, en acceptant/refusant | **alerte Discord/Slack** au propriétaire (une seule par réponse) |
| `printing` | le propriétaire, en lançant l’impression | **push « impression lancée »** |
| `ready` | le propriétaire, en passant une demande à « Terminé » | **push « ta pièce est prête »** |
| `rejected` | le propriétaire, en refusant une demande | **push** de suivi du refus |
| `picked_up` | le propriétaire, en marquant la pièce récupérée | **push** qui invite à laisser une note |
| `feedback` | le demandeur, en enregistrant son avis après le retrait | **alerte Discord/Slack** au propriétaire (une seule par version de l’avis) |

En production, laisse `GMAIL_NOTIFICATIONS_ENABLED` à `false` ou absente. Pour désactiver aussi Gmail sur une ancienne version déployée, retire `GMAIL_USER`, `GMAIL_APP_PASSWORD` et son ancien alias `GMAIL_APP_PASWWORD` si présent, puis redéploie. Le devis reste accessible dans « Mes demandes ». Configure `VITE_ADMIN_EMAILS` pour permettre au propriétaire de déclencher les notifications push.

Sans `WEBHOOK_URL`, les alertes Discord/Slack du mode cloud sont désactivées. En développement (`npm run dev`), `/api/notify` n'existe pas : utilise `vercel dev` pour la tester. La configuration se fait avec la variable serveur WEBHOOK_URL.

Les alertes déclenchées par le demandeur (`new`, `quote_answered`, `feedback`) sont réservées dans `requests/{id}/ownerAlerts` avant l’envoi : le demandeur ne peut ni modifier ni supprimer ce document, donc une même alerte ne part qu’une fois, même si plusieurs instances Vercel reçoivent l’appel. Si le webhook échoue, l’alerte n’est pas renvoyée ; la demande reste visible dans l’administration.

## App Check (anti-robots)

App Check vérifie que les appels à Firestore et aux routes `api/` viennent bien de l’application, et pas d’un script. Le code est prêt mais reste éteint tant que la clé de site n’est pas renseignée.

1. Console Google Cloud → reCAPTCHA Enterprise → crée une clé de site **Web** pour ton domaine Vercel (et `localhost` si besoin).
2. Console Firebase → App Check → Applications → ton application Web → fournisseur **reCAPTCHA Enterprise**, avec cette clé.
3. Vercel : `VITE_FIREBASE_APPCHECK_SITE_KEY` = la clé de site, puis redéploie.
4. En local : ajoute un jeton de debug dans la console Firebase (App Check → ⋯ → Gérer les jetons de debug) et mets-le dans `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` de ton `.env.local`.
5. Surveille les métriques App Check quelques jours. Quand presque toutes les requêtes sont vérifiées, clique sur **Imposer** pour Cloud Firestore, puis ajoute `APPCHECK_ENFORCED=true` dans Vercel pour que `api/quote` exige aussi le jeton.

`api/notify` transmet le jeton App Check du navigateur à Firestore : une fois App Check imposé, un appel sans jeton valide est refusé par Firestore.

## Stack

- **React 19** + **Vite 8** — outillage minimal et rapide
- **Tailwind 4** — styles de l'atelier
- **Firebase 13** (modulaire) — Auth + Firestore
- **lucide-react** — icônes

## Versions

- **v2.1** — Fichiers joints stockés gratuitement dans Firestore, découpés en chunks < 1 Mio hors du document de la file (fin des disparitions de données + migration auto des anciens fichiers base64, sans Firebase Storage payant), support 3MF, choix du matériau, aperçu 3D, progression d'impression, planning estimé, gestion des bobines. Mise à jour des dépendances (Firebase 12, Vite 8.0.16).
- **v2.0** — Refonte SOLID (1 fichier → ~25 modules), DA indigo/violet, Firebase Auth + Firestore, estimation prix via parsing STL, déploiement Vercel
- **v1.0** — Version initiale (un seul fichier `PrintQueueApp.jsx`, style néobrutaliste orange, localStorage uniquement)
