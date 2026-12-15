# TaskD API utilisateur

API NestJS utilisateur TaskD : inscription, connexion, profils/CV, offres, tâches et candidatures. Le service utilise PostgreSQL et pnpm.

## Démarrage local

Prérequis : Node.js 18.18 ou plus récent, pnpm, Docker Compose et PostgreSQL si vous ne lancez pas le conteneur fourni.

```bash
pnpm install
cp .env.example .env
docker compose up -d db
pnpm db:migrate
pnpm start:dev
```

L’API écoute sur `http://localhost:3000`, avec le préfixe `/api/v1`. La documentation interactive est disponible sur `/api/docs` hors production.

Le compte PostgreSQL de `compose.yaml` est réservé au développement local. Remplacez les identifiants et utilisez des secrets d’environnement distincts avant tout déploiement.

## Routes

### `POST /api/v1/auth/register`

```json
{
  "firstName": "Aïcha",
  "lastName": "Kouassi",
  "phone": "+22997000000",
  "email": "aicha@example.com",
  "profession": "Développeuse web",
  "password": "Motdepasse123",
  "role": "collaborator",
  "acceptTerms": true
}
```

Tous les champs sont obligatoires. `role` vaut `delegator` ou `collaborator`. Le téléphone doit être au format international E.164. Le mot de passe doit faire au moins 8 caractères et contenir une lettre et un chiffre. L’API normalise l’email en minuscules, retire les espaces en bordure, hache le mot de passe avec Argon2id, génère un nom d’utilisateur et ouvre une session. Le nom d’utilisateur généré est retourné dans `user.username`.

Réponse `201` :

```json
{
  "user": {
    "id": "uuid",
    "username": "aicha.kouassi.4f2a90bc",
    "firstName": "Aïcha",
    "lastName": "Kouassi",
    "phone": "+22997000000",
    "email": "aicha@example.com",
    "profession": "Développeuse web",
    "role": "collaborator",
    "status": "active",
    "emailVerified": false,
    "createdAt": "2026-11-11T10:00:00.000Z"
  },
  "emailVerificationSent": false
}
```

La session n’est pas renvoyée dans le JSON : son jeton aléatoire est placé dans un cookie `HttpOnly`, `Secure` et `SameSite=Lax`. `emailVerificationSent` vaut `false` en local tant qu’aucun SMTP n’est configuré.

### `POST /api/v1/auth/login`

```json
{ "identifier": "aicha@example.com", "password": "Motdepasse123" }
```

`identifier` accepte l’email (insensible à la casse) ou le nom d’utilisateur retourné à l’inscription. Les identifiants erronés produisent le même message. Après 5 échecs en 15 minutes, l’identifiant du compte est bloqué pendant 15 minutes.

### `GET /api/v1/auth/me`

Route protégée par le cookie de session. Elle retourne les informations publiques du compte et prolonge l’expiration d’inactivité de 7 jours.

### `POST /api/v1/auth/logout`

Révoque la session courante côté PostgreSQL et supprime le cookie. Réponse `204`.

### `POST /api/v1/auth/email-verification/confirm`

```json
{ "token": "jeton-reçu-par-email" }
```

Le jeton de confirmation expire après 24 heures et ne fonctionne qu’une fois. Configurez `SMTP_URL` et `EMAIL_FROM` pour envoyer les emails. Ils sont obligatoires en production; en développement, l’inscription fonctionne sans SMTP mais `emailVerificationSent` sera `false`.

## Configuration

`FRONTEND_ORIGIN` doit être l’origine exacte du frontend (schéma, hôte et port, sans chemin). Le CORS autorise les cookies uniquement depuis cette origine et les requêtes d’écriture provenant d’une autre origine sont refusées. `COOKIE_SECURE` vaut `true` par défaut; gardez cette valeur en production. `COOKIE_DOMAIN` doit rester vide avec le cookie `__Host-`.

La limitation de connexion par compte est stockée en base et fonctionne sur plusieurs instances. Le cahier des charges prévoit également une limite par adresse IP à la passerelle : configurez cette limite dans la passerelle ou le reverse proxy déployé devant ce service.

## API utilisateur : profils, CV, offres et tâches

Toutes les routes utilisent le préfixe `/api/v1`. Les routes protégées utilisent le cookie de session obtenu à l’inscription ou à la connexion. Le rôle `delegator` crée les offres et les tâches; le rôle `collaborator` complète son profil, recherche les tâches et postule.

### Profil et CV

- `GET /profiles/me` : lire son profil, ses profils métier et son CV.
- `PATCH /profiles/me` : modifier `firstName`, `lastName`, `phone`, `profession` ou `avatarUrl`.
- `GET /profiles/me/completion` : connaître les éléments manquants du profil collaborateur.
- `PUT /profiles/me/professional-profiles` : remplacer la liste de profils métier (0 à 5; intitulé de 3 à 80 caractères).
- `GET /profiles/me/cv` et `PUT /profiles/me/cv` : lire ou remplacer le CV.
- `GET /profiles/:userId` : lire le profil public d’un collaborateur connecté. L’email et le téléphone sont masqués sauf pour le propriétaire ou un délégueur ayant reçu une candidature.

Exemple de remplacement des profils métier :

```json
{ "profiles": [{ "title": "Développeuse web" }, { "title": "Intégratrice frontend" }] }
```

Exemple de CV :

```json
{
  "functionTitle": "Développeuse web",
  "biography": "Je réalise des applications web.",
  "experiences": [
    { "name": "Agence Exemple", "startMonth": 1, "startYear": 2023, "endMonth": null, "endYear": null, "activity": "Applications web" }
  ],
  "skills": [{ "skillId": "UUID_RETOURNE_PAR_SKILLS", "context": "Développement d’API" }]
}
```

`GET /skills` retourne le référentiel initial de compétences à utiliser dans le CV et les tâches. Pour postuler, le collaborateur doit avoir au moins un profil métier, un CV, une expérience et une compétence.

### Offres et tâches

- `POST /offers` : créer une offre en brouillon (délégueur).
- `GET /offers/mine` : lister ses offres avec `page`, `pageSize`, `search` et `status`.
- `PATCH /offers/:offerId` : modifier une offre brouillon qui vous appartient.
- `POST /offers/:offerId/tasks` : créer le brouillon d’une tâche avec son titre, sa description et sa deadline.
- `PATCH /offers/:offerId/tasks/:taskId` : enregistrer le niveau, le budget et les compétences de la tâche.
- `POST /offers/:offerId/tasks/:taskId/publish` : vérifier et publier la tâche. La réponse contient `budgetWarning` si les budgets maximum des tâches dépassent celui de l’offre.
- `GET /offers` : chercher les offres publiées (collaborateur), avec `search`, `page`, `pageSize` et un ou plusieurs `skillId`.
- `GET /offers/:offerId` : lire le détail de l’offre et de ses tâches visibles.
- `GET /tasks/open` : chercher les tâches publiées et encore disponibles.
- `GET /tasks/:taskId` : lire une tâche.
- `POST /tasks/:taskId/applications` : postuler avec un message facultatif (`motivation`, 1 000 caractères maximum).
- `GET /tasks/me/applications` : lister ses candidatures.
- `GET /tasks/:taskId/applications` : lister les candidatures reçues (propriétaire délégueur uniquement).
- `DELETE /tasks/:taskId/applications/me` : retirer une candidature encore en attente.

Exemple de création d’offre :

```json
{ "name": "Site vitrine", "description": "Création du site de l’entreprise", "currency": "XOF", "budgetMin": 100000, "budgetMax": 250000 }
```

Exemple de création de tâche (première étape) :

```json
{ "name": "Créer la page d’accueil", "description": "Réaliser une page responsive avec les sections décrites dans le brief.", "deadline": "2027-01-15", "slots": 1 }
```

Exemple de mise à jour avant publication :

```json
{ "requiredLevel": "intermediate", "budgetMin": 30000, "budgetMax": 60000, "skillIds": ["UUID_RETOURNE_PAR_SKILLS"] }
```

Les offres et tâches brouillon sont visibles uniquement par leur propriétaire. Une tâche publiée doit avoir une deadline au moins égale au lendemain, au moins une compétence, un niveau et une fourchette de budget valide. Les tâches doivent utiliser la devise de leur offre. Les recherches sont paginées et ignorent la casse et les accents.

La migration `002-user-marketplace.sql` crée les tables de profils, CV, compétences, offres, tâches et candidatures. Après l’avoir ajoutée, lancez `pnpm db:migrate`.

### Périmètre actuel

Les parcours d’inscription/connexion, profil/CV, publication d’offres/tâches, recherche et candidature sont présents. Le stockage de pièces jointes, les quiz, la sélection finale d’un candidat, les paiements et les statistiques d’exécution nécessitent les modules correspondants et restent à développer.
