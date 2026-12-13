// Réglages lus dans les variables d'environnement Vercel (Settings > Environment Variables).
const E = process.env;
const n = (v, d) => (v !== undefined && v !== "" && !isNaN(parseFloat(v)) ? parseFloat(v) : d);

export const TZ = "Europe/Paris";

// Champs attendus par le script météo (mêmes noms que l'ancien formulaire TRMNL)
export function meteoFields() {
  return {
    application_key: E.ECOWITT_APPLICATION_KEY || "",
    api_key: E.ECOWITT_API_KEY || "",
    mac: E.ECOWITT_MAC || "",
    lieu: E.LIEU || "Le Touvet",
    altitude: E.ALTITUDE || "250",
    meteoblue_key: E.METEOBLUE_KEY || "",
    meteoblue_heures: E.METEOBLUE_HEURES || "6",
    latitude: E.LATITUDE || "45.357",
    longitude: E.LONGITUDE || "5.951",
    rain_source: E.PLUVIOMETRE || "wh40h",
    pool_channel: E.CAPTEUR_PISCINE || "temp_and_humidity_ch1",
  };
}

export const TRMNL = {
  refresh: Math.max(60, n(E.TRMNL_RAFRAICHISSEMENT, 180)), // secondes
  nuitDebut: n(E.TRMNL_NUIT_DEBUT, 22), // heure
  nuitFin: n(E.TRMNL_NUIT_FIN, 5), // heure
  retourMin: n(E.TRMNL_RETOUR_PRINCIPALE_MIN, 10), // minutes avant de revenir sur la page principale
  mac: (E.TRMNL_MAC || "").trim().toUpperCase(),
  pages: (E.TRMNL_PAGES || "principale,linky,records,graphes,piscine").split(",").map((s) => s.trim()).filter(Boolean),
};

export const LINKY = {
  token: (E.LINKY_TOKEN || "").trim(),
  prm: (E.LINKY_PRM || "").trim(),
  prixKwh: n(E.LINKY_PRIX_KWH, 0), // € TTC par kWh, 0 = pas d'estimation en euros
};

export const ACCESS_CODE = (E.CODE_ACCES || "").trim();
