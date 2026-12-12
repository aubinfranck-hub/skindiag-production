# SkinDiag Boutique : lancement sur Coolify

- Public : /boutique. Service isolé du projet DiagAssist. Dockerfile, port interne 3000, base PostgreSQL dédiée ; ne pas utiliser la base DiagAssist. Pour une base locale sur le réseau privé Coolify uniquement, définir DATABASE_SSL=disable si PostgreSQL ne gère pas TLS.
- Catalogue et prix : seuls les SKU actifs, avec quantité réellement comptée. Saisir le prix de base 4000, 7000 ou 8000 ; le serveur ajoute exactement 4000 F CFA, une seule fois. Ne pas publier les anciens visuels promotionnels.
- BOUTIQUE_WHATSAPP : numéro public du partenaire au format 225NNNNNNNNNN. Le bouton ouvre un brouillon après confirmation. Aucun message n'est envoyé automatiquement.
- BOUTIQUE_CHECKOUT_ENABLED : vrai uniquement après contrôle de la base, du stock et du parcours sur HTTPS. Sans cette variable, aucune commande n'est acceptée. Le client reçoit une référence ; pas de débit. Livraison et règlement restent à confirmer.
- L’administrateur authentifié dispose d’un bloc SkinDiag Boutique pour les produits et les commandes. Ne saisir comme stock que les unités réellement comptées.
- Tester en préproduction avec un SKU fictif inactif en production : +4000, quantité, création d'une commande, nouvelle soumission sans doublon, tentative au-delà du stock, référence et brouillon WhatsApp. N'envoyer aucun message ni encaisser en test automatique.
- Vidéos de marques confirmées par YouTube : gKVO7lmvoyg (Medicube Zero Pore Pads 2.0) ; KxriCuqhgWY (Simple Soothing Facial Toner) ; oYZWGLPX9ow (Simple Refreshing Facial Wash). Rattacher seulement aux références exactes.
- Références repérées, quantités non confirmées : Celimax Pore + Dark Spot Brightening Serum 30 ml (11000), Anua Niacinamide 10 + TXA 4 Serum 30 ml (11000), Medicube Glutathione Glow Serum 30 g (11000), Medicube Collagen Jelly Cream 110 ml (12000), Celimax Retinal Shot Tightening Booster 15 ml (12000). Ne pas publier les associations Arencia / Celimax ambiguës avant confirmation.
