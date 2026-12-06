# Isomesh — sécurité

Audit du serveur (`server/server.js`) et de l'app (`index.html`). Toutes les corrections ont été testées sur un serveur local avec des comptes de test.

## Failles trouvées et corrigées

| # | Gravité | Faille | Correction | Test |
|---|---|---|---|---|
| 1 | **Haute** | **XSS stockée entre collaborateurs** : une couleur ou une image d'icône personnalisée pouvait contenir `" onmouseover="…`. Elle était insérée telle quelle dans le HTML/SVG, donc exécutée chez les autres membres (y compris un admin). Même risque avec un fichier `.json` importé. | Assainissement côté serveur **et** côté app (`secDeep`) : couleurs limitées à `#hex`, noms, `rgb()`/`hsl()` ; images limitées à `data:image/...;base64`. Clés `__proto__` / `constructor` supprimées. Échappement des `src` d'icônes. | Un document piégé ressort nettoyé ✓ |
| 2 | **Haute** | **CSP permissive** (`script-src 'unsafe-inline'`) : tout script injecté aurait pu s'exécuter. | CSP stricte par **empreintes SHA-256** des scripts de la page, calculées au démarrage. Les `onclick=` injectés et les scripts étrangers sont bloqués. Ajout de `object-src 'none'`, `base-uri 'none'` et `form-action 'self'`. | App et page 404 fonctionnent sans erreur CSP ✓ |
| 3 | Moyenne | **Code d'installation devinable sans limite** (`/api/setup`). | Même limite que la connexion : 10 essais par IP toutes les 10 min. | 11e essai → 429 ✓ |
| 4 | Moyenne | **Changer de mot de passe ne déconnectait pas les autres sessions.** Un cookie volé restait donc valable. | Changement par l'utilisateur : ses autres sessions sont fermées. Changement par un admin ou en ligne de commande : toutes ses sessions sont fermées. | Autre session → 401, session courante → 200 ✓ |
| 5 | Moyenne | **Énumération des identifiants** : la réponse était plus rapide si le compte n'existait pas (pas de calcul scrypt). | Calcul scrypt factice quand le compte est inconnu : temps de réponse identique. | ✓ |
| 6 | Moyenne | **WebSocket sans en-tête Origin accepté.** | En-tête `Origin` obligatoire et identique à l'hôte. | 403 ✓ |
| 7 | Basse | Écritures acceptées avec n'importe quel `Content-Type`. | `application/json` exigé (en plus de l'en-tête anti-CSRF `X-Isomesh`). | 415 ✓ |
| 8 | Basse | En-têtes manquants. | `Strict-Transport-Security` (HTTPS), `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Permissions-Policy`. CSP `default-src 'none'` sur les réponses de l'API. | ✓ |
| 9 | Basse | Table anti-bruteforce et sessions expirées jamais purgées (mémoire). | Purge toutes les 10 min. | — |
| 10 | Basse | Messages WebSocket sans limite de nombre d'opérations (déni de service). | 5 000 opérations maximum par message. | — |
| 11 | Info | `HEAD /` renvoyait la page 404. | Corrigé. | ✓ |
| 12 | Nouveau | **Import d'icône depuis un lien** : risque de SSRF (le serveur contacte une adresse choisie par l'utilisateur). | http(s) uniquement ; adresses privées, locales et de métadonnées cloud refusées, vérifiées sur l'IP réellement contactée (y compris après redirection, 3 max.) ; 2 Mo, 10 s ; contenu vérifié par signature (PNG, JPEG, GIF, WebP, SVG) ; 10 imports / 10 min par compte. | `127.0.0.1`, `169.254.169.254`, `[::1]`, `localtest.me` → refusés ✓ |
| 13 | Nouveau | **Intégration en iframe** (`/e/<jeton>`). | Seule cette page accepte d'être affichée dans un autre site. Le cookie de session (`SameSite=Strict`) n'y est jamais envoyé : la page n'affiche qu'un lien de consultation en lecture seule, sans commentaires. Toutes les autres pages gardent `frame-ancestors 'none'`. | En-têtes vérifiés ✓ |
| 14 | Nouveau | **Traçabilité.** | Journal d'audit (`audit.log`, droits 600, rotation à 5 Mo) : connexions et échecs, comptes, rôles, droits, liens créés/consultés/révoqués, suppressions. Consultable et exportable par les admins. | ✓ |
| 15 | Moyenne | **Identifiants et champs numériques non contrôlés** : un collaborateur malveillant pouvait placer du texte dans l'identifiant ou la position d'un élément, inséré tel quel dans le SVG des autres (la CSP empêchait l'exécution, mais pas l'injection de balises). | Identifiants limités à lettres, chiffres et `_ . : -` ; positions, tailles et épaisseurs converties en nombres, sinon supprimées. Contrôle côté serveur et côté navigateur. | Test automatisé ✓ |
| 16 | Basse | **Balayage des liens de consultation** : chaque essai parcourt tous les schémas. | 10 liens inconnus par IP toutes les 10 min, puis 429. | 11e essai → 429 ✓ |
| 17 | Nouveau | **Dossiers d'équipe** : un dossier est visible de tous, mais pas forcément les schémas qu'il contient. | La liste ne renvoie que les placements des schémas que la personne peut lire. Seul le créateur ou un admin renomme ou supprime un dossier ; ranger un schéma demande le droit de modification. Noms nettoyés (caractères de contrôle, 60 caractères), couleurs validées, 200 dossiers maximum. Les dossiers personnels ne sont jamais renvoyés aux autres comptes. Arborescence vérifiée côté serveur (parent inconnu, boucle ou plus de 8 niveaux → racine). Rendre personnelle une branche d'équipe qui contient des dossiers d'autres personnes est réservé aux admins ; en partageant une branche, seuls les schémas que l'on peut modifier la suivent. Décider qu'un dossier est personnel ou d'équipe (partager une branche, la rendre personnelle, créer un dossier d'équipe à la racine) demande le droit « Partage des dossiers » : toujours accordé aux admins, coché par un admin pour un membre, jamais pour un lecteur. Un membre sans ce droit peut seulement ajouter des sous-dossiers dans un dossier d'équipe existant ; il ne peut pas s'accorder le droit lui-même, et chaque changement de ce droit est inscrit au journal d'audit. | 56 tests ✓ |
| 18 | Nouveau | **Suppression accidentelle ou malveillante** d'un schéma. | Corbeille : le schéma, son historique et son aperçu sont déplacés et restent restaurables 30 jours, puis purgés automatiquement. Seuls ceux qui pouvaient gérer le schéma le voient dans la corbeille ; liens de consultation suspendus pendant ce temps. Restauration et suppression définitive journalisées. | 16 tests ✓ |
| 19 | Nouveau | **Plusieurs clients sur un même serveur** : un technicien qui ne travaille que pour le client B voit les schémas et le nom du dossier du client A. | **Dossiers réservés** : un dossier d'équipe peut avoir sa propre liste de membres (lecture, modification, gestion). Lui et ses sous-dossiers sont invisibles pour les autres comptes (réponse « introuvable », comme pour un schéma sans droit). Les schémas rangés dedans prennent les droits des membres et leur accès « équipe » passe à « aucun », pour ne jamais redevenir visibles de tous s'ils en sortent. Création et duplication rangées par le serveur dans le même appel : aucun instant où le schéma serait visible de tous. Réserver demande le droit « Partage des dossiers » ; gérer les membres demande « Gestion » sur le dossier ; un gestionnaire ne peut pas se retirer lui-même ; un dossier réservé ne peut pas devenir personnel. Lecteurs plafonnés à la lecture, changements de membres appliqués aux sessions ouvertes et journalisés. | 43 tests ✓ |

## Déjà en place (vérifié)

Dernière vérification : décembre 2026, 35 tests d'attaque automatisés sur un serveur de test, plus 115 sur les dossiers, l'arborescence, les dossiers réservés, le droit de partage des dossiers et la corbeille (en-têtes, CSRF, droits, traversée de chemin, SSRF, WebSocket, injections, limites de tentatives) : tous passent.

- Mots de passe **scrypt** salés, comparaison à temps constant.
- Sessions : jeton aléatoire de 256 bits, seule son empreinte SHA-256 est stockée.
- Cookie `HttpOnly`, `SameSite=Strict`, `Secure`.
- Droits vérifiés côté serveur sur chaque route et chaque message WebSocket. Un lecteur ne peut envoyer que ses commentaires.
- Identifiants validés par regex : pas de traversée de chemin.
- Liens de consultation : jeton de 192 bits, stocké haché, avec expiration, sans les commentaires.
- Service systemd durci, écoute sur 127.0.0.1 uniquement, HTTPS par Caddy.

## Recommandations restantes

- Activer des **sauvegardes régulières** : la tâche « Sauvegarder Isomesh » du dashboard HomeServeur.
- Garder Debian à jour : la tâche « Mettre à jour le système », ou `unattended-upgrades`, déjà actif.
- Mots de passe : **12 caractères minimum** (porté de 8 à 12). Les mots de passe existants plus courts restent valables jusqu'au prochain changement.
