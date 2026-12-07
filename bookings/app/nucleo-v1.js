/* DEWAN Bookings · núcleo v1
   Fechas en la hora del negocio, agenda (simulada en la demo), disponibilidad, reglas de reserva y validaciones.
   Corre IGUAL en el navegador (página y panel) y en n8n (Code node): aquí no se toca window, DOM ni localStorage.
   Lo que cambia de un lado a otro (dónde se guardan las reservas) entra con K.usarDatos({reservas, bloqueos, estados}). */
(function (raiz) {
  "use strict";

  var DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  var DIAS_C = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var MESES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  // clientes inventados para la agenda simulada de la demo
  var CLIENTES = ["Andrés P.", "Bryan C.", "Carlos V.", "Cristian M.", "Daniel G.", "David R.", "Diego S.", "Édison T.", "Fernando L.",
    "Gabriel A.", "Jefferson B.", "Jhon Q.", "Jorge E.", "José L.", "Juan C.", "Kevin A.", "Luis M.", "Marco P.", "Mateo J.",
    "Miguel H.", "Pablo N.", "Ricardo Z.", "Santiago O.", "Steven C.", "Wilson Y.", "Xavier D.", "Alex F.", "Dylan R.", "Ismael T.",
    "Adrián V.", "Bruno S.", "Leonardo G."];
  var OCUPAN = { confirmada: 1, llego: 1, atendida: 1, novino: 1 };

  function dos(n) { return (n < 10 ? "0" : "") + n; }

  function semilla(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    var a = h >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function crear(N) {
    var INT = N.intervalo || 30;
    var TZ = N.zonaHoraria || "America/Guayaquil";
    var V = N.version || "v1";
    var RUTA = N.rutaImg || "img/";
    var datos = { reservas: [], bloqueos: [], estados: {} };
    var cacheBase = {};

    /* ── Tiempo ── */
    function ahora() {
      try {
        var p = {};
        new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
          .formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
        return { fecha: p.year + "-" + p.month + "-" + p.day, min: (+p.hour % 24) * 60 + +p.minute };
      } catch (err) {
        var d = new Date();
        return { fecha: d.getFullYear() + "-" + dos(d.getMonth() + 1) + "-" + dos(d.getDate()), min: d.getHours() * 60 + d.getMinutes() };
      }
    }
    function utc(f) { var p = f.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
    function iso(d) { return d.getUTCFullYear() + "-" + dos(d.getUTCMonth() + 1) + "-" + dos(d.getUTCDate()); }
    function sumar(f, n) { var d = utc(f); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
    function dsem(f) { return utc(f).getUTCDay(); }
    function difDias(a, b) { return Math.round((utc(b) - utc(a)) / 864e5); }
    function aMin(h) { var p = String(h).split(":"); return +p[0] * 60 + +p[1]; }
    function hm(m) { return dos(Math.floor(m / 60)) + ":" + dos(m % 60); }
    function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
    function fLargo(f) { var d = utc(f); return DIAS[d.getUTCDay()] + " " + d.getUTCDate() + " de " + MESES[d.getUTCMonth()]; }
    function fCorto(f) { var d = utc(f); return DIAS_C[d.getUTCDay()] + " " + d.getUTCDate() + " " + MESES_C[d.getUTCMonth()]; }
    function fRel(f) {
      var hoy = ahora().fecha;
      if (f === hoy) return "Hoy";
      if (f === sumar(hoy, 1)) return "Mañana";
      return cap(fCorto(f));
    }
    /* «Hoy, lunes 7 de diciembre» / «Martes 8 de diciembre» */
    function fCompleta(f) { var r = fRel(f); return r === "Hoy" || r === "Mañana" ? r + ", " + fLargo(f) : cap(fLargo(f)); }
    function horario(f) { var h = N.horario[String(dsem(f))]; return h ? { ini: aMin(h[0]), fin: aMin(h[1]) } : null; }
    /* minutos que hay que sumar a la hora local para pasar a UTC (Ecuador: 300) */
    function desfase(f) {
      try {
        var d = utc(f); d.setUTCHours(12);
        var p = {};
        new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
        return 12 * 60 - (+p.hour * 60 + +p.minute);
      } catch (err) { return 300; }
    }

    /* ── Catálogo ── */
    function servicio(id) { for (var i = 0; i < N.servicios.length; i++) if (N.servicios[i].id === id) return N.servicios[i]; return null; }
    function barbero(id) { for (var i = 0; i < N.barberos.length; i++) if (N.barberos[i].id === id) return N.barberos[i]; return null; }
    function precio(p) { return "$" + (p % 1 ? p.toFixed(2).replace(".", ",") : p); }
    function img(n) { return RUTA + n + "-" + V + ".webp"; }
    function primerNombre(b) { return b ? b.nombre.split(" ")[0] : ""; }

    /* ── Agenda simulada: siempre la misma para cada barbero y día (no depende de cuándo se mira) ── */
    function agendaBase(b, f) {
      var clave = b.id + "|" + f;
      if (cacheBase[clave] !== undefined) return cacheBase[clave];
      var h = horario(f);
      if (!h || b.dias.indexOf(dsem(f)) < 0) return (cacheBase[clave] = null);
      var n = Math.floor((h.fin - h.ini) / INT), ocup = [], citas = [], i, k, almuerzo = null;
      for (i = 0; i < n; i++) ocup.push(false);
      if (dsem(f) !== 6) { // almuerzo de 1 hora, cada barbero a una hora distinta
        var idx = N.barberos.indexOf(b), ai = (12 * 60 + 30 + ((idx + 1) % 4) * 30 - h.ini) / INT;
        almuerzo = { i: ai, n: 60 / INT };
        for (k = 0; k < almuerzo.n; k++) if (ai + k >= 0 && ai + k < n) ocup[ai + k] = true;
      }
      var rnd = semilla(N.id + "|" + b.id + "|" + f), rnd2 = semilla("c|" + N.id + "|" + b.id + "|" + f);
      var cortos = N.servicios.filter(function (s) { return Math.ceil(s.min / INT) <= 1; });
      var largos = N.servicios.filter(function (s) { return Math.ceil(s.min / INT) === 2; });
      var factor = dsem(f) === 6 ? 1.15 : 1;
      i = 0;
      while (i < n) {
        if (ocup[i]) { i++; continue; }
        var m = h.ini + i * INT;
        var pico = m >= 17 * 60 ? 1.3 : m < 11 * 60 ? 0.7 : 1;
        if (rnd() < (b.ocupacion || 0.45) * factor * pico * 0.7) {
          var largo = rnd() < 0.55 ? 1 : 2;
          if (largo === 2 && (i + 1 >= n || ocup[i + 1] || !largos.length)) largo = 1;
          var lista = largo === 2 ? largos : (cortos.length ? cortos : N.servicios);
          var s = lista[Math.floor(rnd2() * lista.length)];
          for (k = 0; k < largo; k++) ocup[i + k] = true;
          citas.push({ i: i, n: largo, servicio: s.id, cliente: CLIENTES[Math.floor(rnd2() * CLIENTES.length)], origen: rnd2() < 0.55 ? "web" : "local" });
          i += largo;
        } else i++;
      }
      return (cacheBase[clave] = { ocup: ocup, citas: citas, almuerzo: almuerzo });
    }

    function activa(r) { return !!OCUPAN[r.estado || "confirmada"]; }
    function bloquesDe(r) { var s = servicio(r.servicio); return Math.ceil((s ? s.min : INT) / INT); }

    /* bloques ocupados de un barbero en un día: agenda simulada + reservas + horas bloqueadas */
    function ocupacion(b, f, ignorar) {
      var base = agendaBase(b, f);
      if (!base) return null;
      var oc = base.ocup.slice(), h = horario(f);
      // una cita simulada que el negocio canceló deja su hora libre
      base.citas.forEach(function (c) { if (datos.estados["s|" + b.id + "|" + f + "|" + c.i] === "cancelada") for (var k = 0; k < c.n; k++) oc[c.i + k] = false; });
      var marcar = function (hora, n) { var ini = (aMin(hora) - h.ini) / INT; for (var k = 0; k < n; k++) if (ini + k >= 0 && ini + k < oc.length) oc[ini + k] = true; };
      datos.reservas.forEach(function (r) { if (r.barbero === b.id && r.fecha === f && activa(r) && r.codigo !== ignorar) marcar(r.hora, bloquesDe(r)); });
      datos.bloqueos.forEach(function (x) { if (x.barbero === b.id && x.fecha === f) marcar(x.hora, x.n || 1); });
      return oc;
    }

    /* inicios libres (minutos) de un barbero en un día para una duración */
    function iniciosBarbero(b, f, dur, opc) {
      opc = opc || {};
      var oc = ocupacion(b, f, opc.ignorar);
      if (!oc) return [];
      var ya = ahora();
      if (f < ya.fecha) return [];
      var h = horario(f), n = Math.ceil(dur / INT), out = [];
      var minimo = f === ya.fecha && !opc.sinAnticipacion ? ya.min + (N.anticipacionMin || 30) : -1;
      for (var i = 0; i + n <= oc.length; i++) {
        var m = h.ini + i * INT, libre = m >= minimo;
        for (var k = 0; libre && k < n; k++) if (oc[i + k]) libre = false;
        if (libre) out.push(m);
      }
      return out;
    }

    /* { minuto: [barberos libres] } para «cualquiera» o un barbero */
    function inicios(bId, f, dur, opc) {
      var mapa = {};
      var lista = bId && bId !== "cualquiera" ? [barbero(bId)].filter(Boolean) : N.barberos;
      lista.forEach(function (b) { iniciosBarbero(b, f, dur, opc).forEach(function (m) { (mapa[m] = mapa[m] || []).push(b.id); }); });
      return mapa;
    }
    function minutos(mapa) { return Object.keys(mapa).map(Number).sort(function (a, b) { return a - b; }); }
    function cuantos(bId, f, dur) { return Object.keys(inicios(bId, f, dur)).length; }

    /* para «cualquier profesional»: el que tenga el día más libre */
    function elegir(ids, f) {
      return ids.slice().sort(function (a, b) {
        var oa = (ocupacion(barbero(a), f) || []).filter(Boolean).length, ob = (ocupacion(barbero(b), f) || []).filter(Boolean).length;
        return oa - ob;
      })[0];
    }
    function proximo(bId, dur, maxDias) {
      var hoy = ahora().fecha;
      for (var d = 0; d < (maxDias || N.diasVisibles || 21); d++) {
        var f = sumar(hoy, d), mapa = inicios(bId, f, dur), ms = minutos(mapa);
        if (ms.length) return { fecha: f, min: ms[0], barbero: elegir(mapa[ms[0]], f) };
      }
      return null;
    }
    function libres(bId, f, m, dur, opc) { var mapa = inicios(bId, f, dur, opc); return mapa[m] || null; }

    /* todo lo que pasa en un día, por barbero (para el panel) */
    function citasDia(f) {
      var ya = ahora(), h = horario(f);
      return N.barberos.map(function (b) {
        var base = agendaBase(b, f), lista = [];
        if (!base) return { barbero: b, abierto: false, citas: [] };
        var reales = datos.reservas.filter(function (r) { return r.barbero === b.id && r.fecha === f; });
        var pasada = function (fin) { return f < ya.fecha || (f === ya.fecha && fin <= ya.min); };
        base.citas.forEach(function (c) {
          var s = servicio(c.servicio), ini = h.ini + c.i * INT, fin = ini + s.min, clave = "s|" + b.id + "|" + f + "|" + c.i;
          lista.push({ tipo: "sim", clave: clave, ini: ini, fin: fin, bloques: c.n, servicio: s, cliente: c.cliente, origen: c.origen,
            estado: datos.estados[clave] || (pasada(fin) ? "atendida" : "confirmada") });
        });
        reales.forEach(function (r) {
          var s = servicio(r.servicio), ini = aMin(r.hora);
          lista.push({ tipo: "reserva", clave: r.codigo, ini: ini, fin: ini + (s ? s.min : INT), bloques: bloquesDe(r), servicio: s, cliente: r.nombre,
            telefono: r.telefono, origen: r.origen || "web", estado: r.estado || "confirmada", reserva: r });
        });
        datos.bloqueos.forEach(function (x) {
          if (x.barbero !== b.id || x.fecha !== f) return;
          var ini = aMin(x.hora);
          lista.push({ tipo: "bloqueo", clave: x.id, ini: ini, fin: ini + (x.n || 1) * INT, bloques: x.n || 1, bloqueo: x });
        });
        if (base.almuerzo) lista.push({ tipo: "almuerzo", clave: "a|" + b.id, ini: h.ini + base.almuerzo.i * INT, fin: h.ini + (base.almuerzo.i + base.almuerzo.n) * INT, bloques: base.almuerzo.n });
        lista.sort(function (a, c) { return a.ini - c.ini; });
        return { barbero: b, abierto: true, ini: h.ini, fin: h.fin, citas: lista };
      });
    }

    /* ── Validaciones ── */
    function telNormal(t) {
      var d = String(t || "").replace(/\D/g, "");
      if (d.indexOf("593") === 0) d = d.slice(3);
      if (d.charAt(0) === "0") d = d.slice(1);
      return /^9\d{8}$/.test(d) ? "+593" + d : null;
    }
    function telBonito(n) { if (!n) return ""; var d = String(n).replace(/\D/g, "").replace(/^593/, ""); return "0" + d.slice(0, 2) + " " + d.slice(2, 5) + " " + d.slice(5); }
    function nombreOk(t) { t = String(t || "").trim(); return t.length >= 2 && /[A-Za-zÁÉÍÓÚÑÜáéíóúñü].*[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/.test(t); }
    function limpiarNombre(t) { return String(t || "").trim().replace(/\s+/g, " ").slice(0, 60); }
    function nuevoCodigo(rnd) {
      var abc = "ACDEFGHJKMNPQRTUVWXY34679", usados = {}, c;
      datos.reservas.forEach(function (r) { usados[r.codigo] = 1; });
      rnd = rnd || Math.random;
      do { c = (N.prefijoCodigo || "BK") + "-"; for (var i = 0; i < 5; i++) c += abc.charAt(Math.floor(rnd() * abc.length)); } while (usados[c]);
      return c;
    }

    /* Revisa y arma una reserva. No la guarda: quien llama decide dónde (servidor o navegador).
       d = { servicio, barbero ('cualquiera' o id), fecha, hora, nombre, telefono, origen }
       → { ok:true, reserva } · { ok:false, error:'datos'|'servicio'|'barbero'|'fecha'|'ocupado', mensaje } */
    function armarReserva(d, opc) {
      opc = opc || {};
      var s = servicio(d.servicio);
      if (!s) return { ok: false, error: "servicio", mensaje: "Elige un servicio." };
      var quien = d.barbero === "cualquiera" ? "cualquiera" : barbero(d.barbero) ? d.barbero : null;
      if (!quien) return { ok: false, error: "barbero", mensaje: "Elige un barbero." };
      var hoy = ahora().fecha;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.fecha)) || d.fecha < hoy || difDias(hoy, d.fecha) >= (N.diasVisibles || 21) || !horario(d.fecha))
        return { ok: false, error: "fecha", mensaje: "Ese día no está disponible." };
      if (!/^\d{2}:\d{2}$/.test(String(d.hora))) return { ok: false, error: "ocupado", mensaje: "Elige una hora." };
      var nombre = limpiarNombre(d.nombre);
      if (!nombreOk(nombre)) return { ok: false, error: "datos", mensaje: "Escribe tu nombre." };
      var tel = d.telefono ? telNormal(d.telefono) : null;
      if (opc.telefonoObligatorio && !tel) return { ok: false, error: "datos", mensaje: "Ingresa un celular válido." };
      var ids = libres(quien, d.fecha, aMin(d.hora), s.min, { sinAnticipacion: !!opc.sinAnticipacion, ignorar: opc.ignorar });
      if (!ids) return { ok: false, error: "ocupado", mensaje: "Esa hora se acaba de ocupar. Elige otra." };
      var asignado = quien === "cualquiera" ? elegir(ids, d.fecha) : quien;
      return { ok: true, reserva: {
        codigo: nuevoCodigo(opc.rnd), servicio: s.id, barbero: asignado, cualquiera: quien === "cualquiera", fecha: d.fecha, hora: d.hora,
        nombre: nombre, telefono: tel, origen: d.origen || "web", estado: "confirmada", creada: new Date().toISOString(), demo: true
      } };
    }

    /* datos de una persona escondidos (para quien mira sin la clave del negocio) */
    function enmascarar(r) {
      var c = {}; for (var k in r) c[k] = r[k];
      var p = String(r.nombre || "").split(" ");
      c.nombre = p[0] + (p[1] ? " " + p[1].charAt(0) + "." : "");
      c.telefono = r.telefono ? "0" + String(r.telefono).replace(/\D/g, "").replace(/^593/, "").slice(0, 2) + " ••• ••" + String(r.telefono).slice(-2) : null;
      c.codigo = r.codigo ? r.codigo.slice(0, 3) + "•••" + r.codigo.slice(-2) : r.codigo;
      c.oculto = true;
      return c;
    }

    var K = {
      N: N, INT: INT, DIAS: DIAS, DIAS_C: DIAS_C, MESES: MESES, MESES_C: MESES_C,
      ahora: ahora, utc: utc, iso: iso, sumar: sumar, dsem: dsem, difDias: difDias, aMin: aMin, hm: hm, cap: cap,
      fLargo: fLargo, fCorto: fCorto, fRel: fRel, fCompleta: fCompleta, horario: horario, desfase: desfase,
      servicio: servicio, barbero: barbero, precio: precio, img: img, primerNombre: primerNombre,
      agendaBase: agendaBase, ocupacion: ocupacion, iniciosBarbero: iniciosBarbero, inicios: inicios, minutos: minutos,
      cuantos: cuantos, elegir: elegir, proximo: proximo, libres: libres, citasDia: citasDia, activa: activa,
      telNormal: telNormal, telBonito: telBonito, nombreOk: nombreOk, limpiarNombre: limpiarNombre,
      nuevoCodigo: nuevoCodigo, armarReserva: armarReserva, enmascarar: enmascarar, semilla: semilla,
      usarDatos: function (d) {
        d = d || {};
        datos = { reservas: Array.isArray(d.reservas) ? d.reservas : [], bloqueos: Array.isArray(d.bloqueos) ? d.bloqueos : [], estados: d.estados || {} };
      },
      datos: function () { return datos; },
      olvidarCache: function () { cacheBase = {}; }
    };
    return K;
  }

  var api = { crear: crear, version: "1" };
  if (typeof module !== "undefined" && module && module.exports) module.exports = api;
  if (raiz) raiz.DewanNucleo = api;
})(typeof window !== "undefined" ? window : null);
