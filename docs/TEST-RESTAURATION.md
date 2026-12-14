# Tester une restauration complète

Une sauvegarde n'a de valeur que si on sait la restaurer. Cette procédure rejoue une **reprise après sinistre** à partir d'un fichier `.isobak`, sur un serveur **jetable**, sans jamais toucher au serveur de production.

À faire : après la mise en place des sauvegardes, après chaque montée de version majeure, puis **une fois par trimestre** (ou après tout changement du serveur : disque, hébergement, phrase secrète).

## Ce que le test garantit

- **La production n'est pas contactée.** Le script lit seulement le fichier `.isobak` qu'on lui donne. Le serveur de test écoute uniquement sur `127.0.0.1`, sur un port libre, avec un dossier de données temporaire (ou un conteneur et un volume Docker créés pour l'occasion).
- **Rien ne reste.** Serveur, conteneur, volume et données sont effacés à la fin, même en cas d'échec (sauf avec `--garder`).
- **La phrase secrète n'est ni affichée ni écrite.** Elle est saisie au clavier (masquée) ou passée par la variable `ISOMESH_PHRASE`.

## Prérequis

- Le dépôt Isomesh (même version que la production de préférence) et Node.js 18 ou plus.
- Pour le mode Docker : Docker Desktop ou Docker Engine.
- Une sauvegarde **copiée hors du serveur** : **Équipe et droits › Sauvegardes › ⬇** (ou une copie du dossier `sauvegardes` / `ISOMESH_BACKUP_DIR`), et sa **phrase secrète**.

## Lancer le test

```bash
# serveur Node local (le plus rapide)
node tests/restauration/test-restauration.js ~/Sauvegardes/isomesh-20261214-030000-auto.isobak

# dans un conteneur verrouillé, comme en production Docker (image construite depuis le dépôt)
node tests/restauration/test-restauration.js ~/Sauvegardes/isomesh-….isobak --docker

# avec l'image publiée qui tourne en production
node tests/restauration/test-restauration.js ~/Sauvegardes/isomesh-….isobak --docker --image ghcr.io/racinedea/isomesh:2.2.0

# garder une trace écrite
node tests/restauration/test-restauration.js ~/Sauvegardes/isomesh-….isobak --rapport restauration-2026-T4.md
```

Sans fichier sous la main, `npm run test:restauration` fabrique une sauvegarde fictive (2 comptes, 3 schémas, 1 à la corbeille) et déroule le même test : c'est ce que fait la CI à chaque push.

Code de sortie : `0` si tout passe, `1` si un contrôle échoue.

## Ce qui est contrôlé

| Étape | Contrôles |
|---|---|
| **1. Archive** | En-tête lisible (date, type, contenu), AES-256-GCM + scrypt, âge de la sauvegarde (avertissement au-delà de 8 jours), taille compatible avec l'envoi depuis le navigateur (≤ 18 Mo). Puis **déchiffrement indépendant du serveur** (le format est relu par le script lui-même) : le contenu correspond à l'en-tête, au moins un administrateur, tous les JSON se relisent. |
| **2. Serveur neuf** | Démarrage d'un serveur vierge, première installation avec un compte jetable. |
| **3. Restauration** | « Vérifier » puis « Restaurer » par l'API, exactement comme le bouton **Restaurer depuis un fichier** de l'interface (ou, au-delà de 18 Mo, comme un fichier déposé dans le dossier des sauvegardes). La sauvegarde « avant restauration » est créée, le compte jetable disparaît. |
| **4. Fichiers** | Serveur arrêté, **chaque fichier de l'archive est comparé à celui du disque** : identique à l'octet (JSON comparé par contenu pour `reglages.json`, réécrit à la restauration ; `audit.log` doit commencer par le journal archivé). Aucun fichier du serveur d'avant ne subsiste. |
| **5. Application** | Redémarrage sur les données restaurées, connexion d'un administrateur, comptes, chaque schéma s'ouvre, corbeille, **journal d'audit intègre** et contenant l'empreinte notée dans l'en-tête, réglages de sauvegarde repris. |

Pour l'étape 5, la sauvegarde ne contient aucun mot de passe en clair : le script ajoute un administrateur temporaire `verif-restauration` **à la copie jetable seulement**, après la comparaison des fichiers. Si la sauvegarde exige la double authentification, le script l'active pour ce compte temporaire (code TOTP calculé par le script).

## Vérifier avec un vrai compte (recommandé une fois par an)

```bash
node tests/restauration/test-restauration.js ~/Sauvegardes/isomesh-….isobak --garder
```

Le serveur restauré reste allumé à l'adresse affichée (`http://127.0.0.1:<port>`). Connectez-vous avec **votre vrai compte** (mot de passe et double authentification d'origine), ouvrez quelques schémas, l'historique des versions, la corbeille, puis **Ctrl+C** : tout est effacé.

La connexion SSO ne peut pas être testée ainsi (l'adresse du serveur de test n'est pas déclarée chez le fournisseur d'identité) : ses réglages sont seulement vérifiés comme restaurés.

## En cas d'échec

| Message | Cause probable | Que faire |
|---|---|---|
| `Déchiffrement hors serveur — phrase incorrecte, ou fichier modifié ou abîmé` | Mauvaise phrase, phrase changée depuis cette sauvegarde, ou fichier abîmé pendant la copie | Retrouver la phrase de l'époque ; comparer la taille avec l'original ; essayer une autre sauvegarde |
| `Taille compatible… — plus de 18 Mo` (avertissement) | Beaucoup de schémas ou d'aperçus | Lors d'une vraie reprise, déposer le fichier dans `data/sauvegardes` du serveur neuf : il apparaît dans la liste |
| `Fraîcheur — … plus vieille qu'une semaine` (avertissement) | Sauvegardes planifiées arrêtées ou en erreur | Vérifier **Équipe et droits › Sauvegardes** (dernière sauvegarde, erreur affichée) |
| `Chaque fichier… revenu à l'identique` en échec | Disque plein, droits du dossier de données | Lire les fichiers listés ; relancer en mode Docker pour comparer |
| `Journal d'audit intègre` en échec | Journal modifié avant la sauvegarde | Comparer l'empreinte affichée avec celle notée hors du serveur ; voir SECURITE.md, menace 24 |

## Reprise réelle (pour mémoire)

1. Installer Isomesh sur le serveur neuf (même version ou plus récente), créer le compte administrateur avec le lien de première installation.
2. **Équipe et droits › Sauvegardes › Restaurer depuis un fichier**, saisir la phrase secrète, confirmer.
3. Se reconnecter avec un compte d'origine (le compte créé à l'installation n'existe plus) et lancer **Vérifier l'intégrité** du journal d'audit. Les réglages de sauvegarde sont repris de l'archive : les sauvegardes planifiées continuent avec la même phrase secrète.
