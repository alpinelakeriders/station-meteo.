# Station météo Le Touvet sur Vercel : guide

Un seul site Vercel fait tout :

| Adresse | Pour quoi |
|---|---|
| `/` | Écran iPad (6 pages : principale, courbes, records, températures, spots, électricité) |
| `/apercu.html` | Aperçu des 5 pages de l'écran TRMNL avec les vraies données (`?demo` = données fictives) |
| `/api/etat` | État technique : dernier appel du TRMNL, batterie, Linky, mémoire |
| `/api/display`, `/api/setup`, `/api/log`, `/api/screen` | Utilisées par l'écran TRMNL (mode « serveur perso ») |
| `/api/linky` | Consommation Linky (lue par l'iPad) |

## 1. Importer le projet dans Vercel

1. vercel.com > **Add New… > Project**.
2. Dans la liste GitHub, choisis **station-meteo** > **Import**. (Si le dépôt n'apparaît pas : « Adjust GitHub App Permissions » et coche station-meteo.)
3. Framework Preset : **Other**. Ne touche à rien d'autre.
4. Ouvre **Environment Variables** et ajoute (Name / Value) :

| Name | Valeur |
|---|---|
| `ECOWITT_APPLICATION_KEY` | ta clé Application Ecowitt (la même que dans TRMNL) |
| `ECOWITT_API_KEY` | ta clé API Ecowitt |
| `ECOWITT_MAC` | MAC de la GW3000, format `FF:FF:FF:FF:FF:FF` |
| `LINKY_TOKEN` | le jeton Conso API (étape 3), à ajouter plus tard si tu ne l'as pas encore |
| `METEOBLUE_KEY` | facultatif, ta clé meteoblue (sinon Open-Meteo) |

5. **Deploy**. Au bout d'une minute, Vercel donne l'adresse : `https://meteo-le-touvet.vercel.app`.
6. Teste `https://meteo-le-touvet.vercel.app/apercu.html` : les 5 pages doivent s'afficher avec tes vraies mesures.

Toute variable ajoutée ou modifiée plus tard ne compte qu'après un nouveau déploiement : onglet **Deployments** > les « … » du dernier > **Redeploy**.

## 2. Garder les records : mémoire Upstash (gratuit, 2 minutes)

Sans elle, les records et l'historique Linky repartent de zéro à chaque redémarrage du site.

1. Dans le projet Vercel : onglet **Storage** > **Create Database** > **Upstash for Redis** (offre gratuite) > région **Frankfurt** si proposée.
2. **Connect** au projet station-meteo (laisse le préfixe proposé).
3. **Redeploy** (voir plus haut). `/api/etat` doit alors afficher `memoire_permanente : oui`.

## 3. Linky : obtenir le jeton (Conso API, gratuit)

1. Va sur **conso.boris.sh**, clique le bouton pour accéder à ton espace Enedis.
2. Connecte-toi à ton compte Enedis et **accepte le partage** de tes données de consommation.
3. À la fin, la page affiche ton **jeton** (une longue suite `xxx.yyy.zzz`). Copie-le.
4. Vercel > Settings > Environment Variables > `LINKY_TOKEN` = ce jeton. **Redeploy**.

Le site lit Enedis une fois par jour, après 8h (Enedis livre la veille vers 8h). Il récupère 3 ans d'historique au premier passage. Le jeton dure 3 ans.

Facultatif : `LINKY_PRIX_KWH` = prix du kWh TTC (ex. `0.2016`) pour afficher une estimation en euros.

## 4. Passer le TRMNL sur ton site

L'écran va parler directement à ton site au lieu de trmnl.com. Réversible à tout moment.

1. Sur le TRMNL, **appui long sur le bouton** (environ 5 s) : il ouvre son portail de réglage (réseau WiFi « TRMNL »).
2. Avec ton téléphone, connecte-toi au WiFi **TRMNL**. La page de réglage s'ouvre.
3. Choisis ton WiFi habituel, puis **Advanced > Custom Server** (serveur personnalisé) et saisis l'adresse de ton site, **sans rien après** : `https://meteo-le-touvet.vercel.app`
4. Valide. L'écran redémarre et affiche la page principale au bout de quelques secondes.
5. Vérifie sur `https://meteo-le-touvet.vercel.app/api/etat` : la rubrique `trmnl` montre l'heure du dernier appel.

Pour revenir à trmnl.com : même manip, et remets `https://trmnl.app` comme serveur (ou laisse le champ vide).

### Comment il se comporte

- **De 5h à 22h** : rafraîchit toutes les **3 minutes**.
- **De 22h à 5h** : affiche la page principale avec « Veille jusqu'à 5h00 » et dort jusqu'au matin.
- **Bouton, appui simple** : page suivante (principale > records > courbes > piscine > électricité > principale).
- **Bouton, double appui** : retour direct à la page principale.
- Sans appui pendant 10 minutes, il revient seul sur la page principale.
- Autonomie estimée avec ces réglages : environ 3 à 4 semaines par charge.

Réglages modifiables par variables Vercel (puis Redeploy) :

| Name | Défaut | Rôle |
|---|---|---|
| `TRMNL_RAFRAICHISSEMENT` | `180` | secondes entre deux rafraîchissements le jour |
| `TRMNL_NUIT_DEBUT` / `TRMNL_NUIT_FIN` | `22` / `5` | heures de veille |
| `TRMNL_RETOUR_PRINCIPALE_MIN` | `10` | minutes avant retour sur la page principale |
| `TRMNL_PAGES` | `principale,linky,records,graphes,piscine` | pages et ordre au bouton |
| `TRMNL_MAC` | vide | si rempli, seul ce TRMNL est servi |
| `ALTITUDE`, `LIEU`, `CAPTEUR_PISCINE`, `PLUVIOMETRE`, `LATITUDE`, `LONGITUDE` | `250`, `Le Touvet`, `temp_and_humidity_ch1`, `wh40h`, `45.357`, `5.951` | comme dans l'ancien plugin |

## 5. L'iPad

1. Safari > ouvre `https://meteo-le-touvet.vercel.app` > Partager > **Sur l'écran d'accueil**.
2. Plus besoin de saisir les clés : laisse les champs du ⚙︎ vides, le site utilise celles de Vercel. (Si tu les avais déjà saisies, elles restent prioritaires ; tu peux les effacer.)
3. Glisse jusqu'à la 6ᵉ page pour l'électricité.

## Bon à savoir

- **Records du TRMNL** : ils repartent de la mise en service du site (plus les 24 h d'historique Ecowitt). Ceux de l'ancien plugin TRMNL restent dans trmnl.com.
- **Confidentialité** : l'adresse du site n'est connue que de toi. Pour verrouiller la page iPad et la conso Linky, ajoute une variable `CODE_ACCES` (un mot de ton choix) ; il faudra alors le saisir dans le ⚙︎ de l'iPad. L'écran TRMNL n'est pas concerné.
- **Coût** : tout tient dans les offres gratuites (Vercel Hobby, Upstash, Conso API, Open-Meteo).
