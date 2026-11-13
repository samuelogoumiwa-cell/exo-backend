# TaskD Identity API

Service NestJS pour créer un compte TaskD, se connecter par email ou nom d’utilisateur et gérer une session serveur dans un cookie sécurisé. Le service utilise PostgreSQL et pnpm.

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
