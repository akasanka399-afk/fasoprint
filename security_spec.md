# FasoPrint — Spécification de sécurité Firestore

## 1. Invariants de données
1. Un document `/shops/{shopId}` appartient exclusivement à son propriétaire vérifié (`ownerId == request.auth.uid && request.auth.token.email_verified == true`).
2. Un document `/shops/{shopId}/records/{recordId}` ne peut exister que sous un `/shops/{shopId}` existant et appartenant au même `ownerId`.
3. Les enregistrements `records` ne contiennent aucune donnée binaire ni fichier client (les fichiers PDF/JPG transitent temporairement par le serveur Express et sont supprimés après impression).
4. Les documents `/publicShops/{shopCode}` ne contiennent aucune information personnelle (ni e-mail, ni téléphone privé) et ne peuvent être modifiés que par le propriétaire vérifié du `shopId` associé.
5. Les requêtes `list` sur `/shops`, `/shops/{shopId}/records` et `/publicShops` vérifient strictement `resource.data.ownerId == request.auth.uid`.
6. Les champs `createdAt` et `updatedAt` sont validés avec `request.time`.
7. Les champs `ownerId`, `shopId`, `shopCode` et `createdAt` sont immuables après création.
8. Une fois qu'un `PrintRecord` atteint un état terminal (`cancelled`), les mises à jour ultérieures sont bloquées.

## 2. Les 12 charges utiles malveillantes (« Dirty Dozen »)
1. **Usurpation d'identité (`create` shop)** : `ownerId: "autre-uid"` différent de `request.auth.uid` → REFUSÉ.
2. **Champ fantôme (`create` shop)** : ajout d'un champ non déclaré `isAdmin: true` → REFUSÉ (`hasOnly`).
3. **Empoisonnement d'identifiant (`get` shop)** : `shopId` de 1 500 caractères ou contenant des symboles invalides → REFUSÉ (`isValidId`).
4. **Horodatage falsifié (`create` shop)** : `createdAt` fourni par le client différent de `request.time` → REFUSÉ.
5. **Tarif négatif (`update` shop)** : `bwA4Price: -50` → REFUSÉ.
6. **PIN invalide (`update` shop)** : `pin: "abc123"` ne respectant pas `^[0-9]{6}$` → REFUSÉ.
7. **Liste non filtrée (`list` shops)** : requête sans `where('ownerId', '==', uid)` → REFUSÉ.
8. **Enregistrement orphelin (`create` record)** : `shopId` inexistant ou appartenant à un autre utilisateur → REFUSÉ (`get()` Master Gate).
9. **Modification d'un champ immuable (`update` record)** : tentative de modifier `ownerId` ou `createdAt` → REFUSÉ.
10. **Injection de type (`update` record)** : `amountFcfa: "gratuit"` ou `paymentMethod: "crypto"` → REFUSÉ (`isValidPrintRecord`).
11. **Fuite PII (`create` publicShop)** : ajout d'un champ `phoneDisplay` ou `email` dans `/publicShops/{shopCode}` → REFUSÉ (`hasOnly`).
12. **Scraping de l'annuaire (`list` publicShops)** : `list` effectué par un utilisateur non propriétaire → REFUSÉ.
