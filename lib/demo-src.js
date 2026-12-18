// Données de démonstration (même format que l'API Ecowitt v3 et Pioupiou),
// utilisées par le « Mode démo » et pour la maquette. Aucune donnée réelle.
var DEMO_DATA = (function () {
  function v(x, u) { return { time: String(Math.floor(Date.now() / 1000) - 40), unit: u || "", value: String(x) }; }
  function hourF(ts) { var d = new Date(ts * 1000); return d.getHours() + d.getMinutes() / 60; }
  // courbes plausibles d'une journée de décembre à Le Touvet
  function tExt(ts) { var h = hourF(ts); return 3.6 + 3.1 * Math.sin((h - 8.5) / 24 * 2 * Math.PI - 0.2) + 0.25 * Math.sin(ts / 1700); }
  function tInt(ts) { var h = hourF(ts); return 20.2 + (h > 7 && h < 23 ? 1.2 : -0.6) + 0.3 * Math.sin(ts / 3000); }
  function wind(ts) { var h = hourF(ts); return Math.max(0, 6 + 9 * Math.exp(-Math.pow((h - 14.5) / 2.6, 2)) + 2 * Math.sin(ts / 900)); }
  function pAbs(ts) { var a = (ts - (Date.now() / 1000 - 86400)) / 86400; return 990.2 + (a > 0 ? 2.2 * a : 7 * Math.sin(a * 1.3)) + 0.3 * Math.sin(ts / 5000); }
  function pool(ts) { var h = hourF(ts); return 6.1 + 0.5 * Math.sin((h - 10) / 24 * 2 * Math.PI); }
  function sol(ts) { var h = hourF(ts); return h > 8.2 && h < 16.8 ? Math.max(0, 260 * Math.sin((h - 8.2) / 8.6 * Math.PI) * (0.7 + 0.3 * Math.sin(ts / 2000))) : 0; }
  function rainDaily(ts) { var d = new Date(ts * 1000), h = d.getHours() + d.getMinutes() / 60; // un peu de pluie la nuit dernière
    var k = [1, 0, 2.4, 0, 0, 1.7, 0.4][Math.floor(ts / 86400) % 7]; return k * (h < 3 ? 0 : h < 6 ? (h - 3) * 1.1 : 3.3); }
  return {
    rt: function () {
      var n = Math.floor(Date.now() / 1000), t = tExt(n), w = wind(n);
      return {
        outdoor: { temperature: v(t.toFixed(1), "℃"), feels_like: v((t - w / 12).toFixed(1), "℃"), humidity: v(78, "%"), dew_point: v((t - 3.5).toFixed(1), "℃") },
        indoor: { temperature: v(tInt(n).toFixed(1), "℃"), humidity: v(47, "%") },
        solar_and_uvi: { solar: v(sol(n).toFixed(0), "W/m²"), uvi: v(sol(n) > 150 ? 1 : 0, "") },
        rainfall: { rain_rate: v(0, "mm/hr"), daily: v(rainDaily(n), "mm"), hourly: v(0, "mm"), weekly: v(11.4, "mm"), monthly: v(38.2, "mm"), yearly: v(812.6, "mm") },
        wind: { wind_speed: v(w.toFixed(1), "km/h"), wind_gust: v((w * 1.7).toFixed(1), "km/h"), wind_direction: v(338, "º") },
        pressure: { relative: v(1021.4, "hPa"), absolute: v(pAbs(n).toFixed(1), "hPa") },
        temp_and_humidity_ch1: { temperature: v(pool(n).toFixed(1), "℃"), humidity: v(99, "%") },
        pm25_ch1: { real_time_aqi: v(46, ""), pm25: v(11, "µg/m³"), "24_hours_aqi": v(52, "") },
        battery: { temp_humidity_sensor_ch1: v(1.46, "V"), pm25_sensor_ch1: v(5, "") }
      };
    },
    hist: function (now, days, step) {
      days = days || 1; step = step || 300;
      var L = function () { return { unit: "", list: {} }; };
      var h = { outdoor: { temperature: L(), humidity: L() }, indoor: { temperature: L(), humidity: L() }, wind: { wind_speed: L(), wind_gust: L(), wind_direction: L() },
        pressure: { absolute: L(), relative: L() }, rainfall: { daily: L() }, solar_and_uvi: { solar: L() }, temp_and_humidity_ch1: { temperature: L() }, pm25_ch1: { pm25: L() } };
      for (var ts = Math.ceil((now - 86400 * days) / step) * step; ts <= now; ts += step) {
        var w = wind(ts);
        h.outdoor.temperature.list[ts] = tExt(ts).toFixed(1); h.outdoor.humidity.list[ts] = "78";
        h.indoor.temperature.list[ts] = tInt(ts).toFixed(1); h.indoor.humidity.list[ts] = "47";
        h.wind.wind_speed.list[ts] = w.toFixed(1); h.wind.wind_gust.list[ts] = (w * 1.6 + 3 * Math.abs(Math.sin(ts / 700))).toFixed(1);
        h.wind.wind_direction.list[ts] = String(hourF(ts) > 11 && hourF(ts) < 18 ? 335 : 160);
        h.pressure.absolute.list[ts] = pAbs(ts).toFixed(1); h.rainfall.daily.list[ts] = rainDaily(ts).toFixed(1);
        h.solar_and_uvi.solar.list[ts] = sol(ts).toFixed(0); h.temp_and_humidity_ch1.temperature.list[ts] = pool(ts).toFixed(1);
        h.pm25_ch1.pm25.list[ts] = (10 + 4 * Math.sin(ts / 9000)).toFixed(0);
      }
      return h;
    },
    fc: function (now) {
      var mk = function (c, a, b, p, pp, vv, g, dir) { return { c: c, a: a, b: b, p: p, pp: pp, v: vv, g: g, dir: dir }; };
      var d = new Date(now * 1000), k = function (x) { return x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2); };
      var t = new Date((now + 86400) * 1000);
      return { t: now - 1200, s: "om", d: [[k(d), [mk("part", 2, 5, 0, 5, 9, 18, 340), mk("few", 6, 7, 0, 0, 14, 27, 335), mk("sun", 5, 7, 0, 0, 16, 30, 330)]],
        [k(t), [mk("fog", 0, 3, 0, 10, 4, 9, 160), mk("cloud", 4, 5, 0.2, 30, 8, 15, 180), mk("rain", 4, 5, 2.4, 70, 12, 26, 200)]]] };
    },
    spot: function (i, now) {
      var base = i === 0 ? [4, 15, 160, 340] : [3, 20, 200, 20]; // Bourget : brise de N l'après-midi ; Monteynard : thermique de N
      var arch = [];
      for (var ts = Math.ceil((now - 86400) / 240) * 240; ts <= now; ts += 240) {
        var h = hourF(ts), th = Math.exp(-Math.pow((h - 14.5) / 2.4, 2));
        var avg = Math.max(0, base[0] + base[1] * th + 2 * Math.sin(ts / 600));
        arch.push([ts, avg, avg * 1.45 + 2, th > 0.3 ? base[3] : base[2]]);
      }
      var last = arch[arch.length - 1];
      return { arch: arch, live: { meta: { name: i === 0 ? "Aix-les-Bains - Lido" : "Lac de Monteynard" },
        measurements: { date: new Date((now - 180) * 1000).toISOString(), wind_speed_avg: last[1], wind_speed_max: last[2], wind_heading: last[3] } } };
    }
  };
})();
