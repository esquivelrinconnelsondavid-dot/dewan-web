/* DEWAN Bookings · motor de reservas v1
   Lee la ficha del negocio de <script id="bk-negocio"> y arma: reserva en 5 pasos, disponibilidad,
   «Mis reservas», visor de fotos, menú del celular y barra de reserva.
   MODO DEMO: no hay servidor. La agenda ocupada es simulada (siempre la misma para cada día y barbero)
   y las reservas se guardan en este navegador. No se envía ningún mensaje automático. */
(function () {
  "use strict";

  var nodoFicha = document.getElementById("bk-negocio");
  if (!nodoFicha) return;
  var N;
  try { N = JSON.parse(nodoFicha.textContent); } catch (err) { return; }

  var V = N.version || "v1";
  var INT = N.intervalo || 30;
  var TZ = N.zonaHoraria || "America/Guayaquil";
  var DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  var DIAS_C = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var MESES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  var SUAVE = !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ic = function (n, c) { return '<svg class="ic' + (c ? " " + c : "") + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
  var precio = function (p) { return "$" + (p % 1 ? p.toFixed(2).replace(".", ",") : p); };
  var img = function (n) { return "img/" + n + "-" + V + ".webp"; };
  var servicio = function (id) { return N.servicios.filter(function (s) { return s.id === id; })[0] || null; };
  var barbero = function (id) { return N.barberos.filter(function (b) { return b.id === id; })[0] || null; };
  var primerNombre = function (b) { return b ? b.nombre.split(" ")[0] : ""; };

  /* ── Tiempo (siempre en la hora del negocio) ───────────── */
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
  function dos(n) { return (n < 10 ? "0" : "") + n; }
  function utc(iso) { var p = iso.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
  function iso(d) { return d.getUTCFullYear() + "-" + dos(d.getUTCMonth() + 1) + "-" + dos(d.getUTCDate()); }
  function sumar(f, n) { var d = utc(f); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
  function dsem(f) { return utc(f).getUTCDay(); }
  function difDias(a, b) { return Math.round((utc(b) - utc(a)) / 864e5); }
  function aMin(h) { var p = h.split(":"); return +p[0] * 60 + +p[1]; }
  function hm(m) { return dos(Math.floor(m / 60)) + ":" + dos(m % 60); }
  function fLargo(f) { var d = utc(f); return DIAS[d.getUTCDay()] + " " + d.getUTCDate() + " de " + MESES[d.getUTCMonth()]; }
  function fCorto(f) { var d = utc(f); return DIAS_C[d.getUTCDay()] + " " + d.getUTCDate() + " " + MESES_C[d.getUTCMonth()]; }
  function fRel(f) {
    var hoy = ahora().fecha;
    if (f === hoy) return "Hoy";
    if (f === sumar(hoy, 1)) return "Mañana";
    var t = fCorto(f); return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function horario(f) { var h = N.horario[String(dsem(f))]; return h ? { ini: aMin(h[0]), fin: aMin(h[1]) } : null; }

  /* ── Agenda simulada + reservas guardadas ──────────────── */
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

  var cacheBase = {};
  function agendaBase(b, f) {
    var clave = b.id + "|" + f;
    if (cacheBase[clave] !== undefined) return cacheBase[clave];
    var h = horario(f);
    if (!h || b.dias.indexOf(dsem(f)) < 0) return (cacheBase[clave] = null);
    var n = Math.floor((h.fin - h.ini) / INT), ocup = [], i;
    for (i = 0; i < n; i++) ocup.push(false);
    var rnd = semilla(N.id + "|" + b.id + "|" + f);
    var lejos = difDias(ahora().fecha, f);
    var factor = (dsem(f) === 6 ? 1.15 : 1) * (lejos <= 1 ? 1.1 : lejos > 7 ? 0.55 : 0.85);
    i = 0;
    while (i < n) {
      var m = h.ini + i * INT;
      var pico = m >= 17 * 60 ? 1.3 : m < 11 * 60 ? 0.7 : 1;
      if (rnd() < (b.ocupacion || 0.45) * factor * pico * 0.7) {
        var largo = rnd() < 0.55 ? 1 : 2;
        for (var k = 0; k < largo && i + k < n; k++) ocup[i + k] = true;
        i += largo;
      } else i++;
    }
    if (dsem(f) !== 6) { // almuerzo de 1 hora, cada barbero a una hora distinta
      var idx = N.barberos.indexOf(b), alm = 12 * 60 + 30 + ((idx + 1) % 4) * 30;
      for (var j = 0; j < 60 / INT; j++) { var bi = (alm - h.ini) / INT + j; if (bi >= 0 && bi < n) ocup[bi] = true; }
    }
    return (cacheBase[clave] = ocup);
  }

  var CLAVE = "dewan-bookings:" + N.id + ":reservas";
  var CLAVE_CLIENTE = "dewan-bookings:" + N.id + ":cliente";
  var enMemoria = { reservas: [], cliente: null };
  var guardaLocal = true;
  function leerReservas() {
    try { var t = localStorage.getItem(CLAVE); return t ? JSON.parse(t) || [] : enMemoria.reservas; }
    catch (err) { guardaLocal = false; return enMemoria.reservas; }
  }
  function guardarReservas(lista) {
    enMemoria.reservas = lista;
    try { localStorage.setItem(CLAVE, JSON.stringify(lista)); return true; } catch (err) { guardaLocal = false; return false; }
  }
  function leerCliente() {
    try { var t = localStorage.getItem(CLAVE_CLIENTE); return t ? JSON.parse(t) : enMemoria.cliente; } catch (err) { return enMemoria.cliente; }
  }
  function guardarCliente(c) {
    enMemoria.cliente = c;
    try { localStorage.setItem(CLAVE_CLIENTE, JSON.stringify(c)); } catch (err) { /* sin memoria del navegador: se queda en esta visita */ }
  }

  function agenda(b, f) {
    var base = agendaBase(b, f);
    if (!base) return null;
    var ocup = base.slice(), h = horario(f);
    leerReservas().forEach(function (r) {
      if (r.estado !== "confirmada" || r.barbero !== b.id || r.fecha !== f) return;
      var s = servicio(r.servicio), ini = (aMin(r.hora) - h.ini) / INT, n = Math.ceil((s ? s.min : INT) / INT);
      for (var k = 0; k < n; k++) if (ini + k >= 0 && ini + k < ocup.length) ocup[ini + k] = true;
    });
    return ocup;
  }

  /* inicios libres (en minutos) de un barbero en un día para una duración */
  function iniciosBarbero(b, f, dur) {
    var oc = agenda(b, f);
    if (!oc) return [];
    var h = horario(f), n = Math.ceil(dur / INT), ya = ahora(), out = [];
    var minimo = f === ya.fecha ? ya.min + (N.anticipacionMin || 30) : -1;
    if (f < ya.fecha) return [];
    for (var i = 0; i + n <= oc.length; i++) {
      var m = h.ini + i * INT, libre = m >= minimo;
      for (var k = 0; libre && k < n; k++) if (oc[i + k]) libre = false;
      if (libre) out.push(m);
    }
    return out;
  }

  /* { minuto: [barberos libres] } para «cualquiera» o un barbero */
  function inicios(bId, f, dur) {
    var mapa = {};
    var lista = bId && bId !== "cualquiera" ? [barbero(bId)].filter(Boolean) : N.barberos;
    lista.forEach(function (b) {
      iniciosBarbero(b, f, dur).forEach(function (m) { (mapa[m] = mapa[m] || []).push(b.id); });
    });
    return mapa;
  }
  function cuantos(bId, f, dur) { return Object.keys(inicios(bId, f, dur)).length; }

  function proximo(bId, dur, maxDias) {
    var hoy = ahora().fecha;
    for (var d = 0; d < (maxDias || N.diasVisibles || 21); d++) {
      var f = sumar(hoy, d), mapa = inicios(bId, f, dur), ms = Object.keys(mapa).map(Number).sort(function (a, b) { return a - b; });
      if (ms.length) return { fecha: f, min: ms[0], barbero: elegir(mapa[ms[0]], f) };
    }
    return null;
  }

  /* para «cualquier profesional»: el que tenga el día más libre */
  function elegir(ids, f) {
    return ids.slice().sort(function (a, b) {
      var oa = (agenda(barbero(a), f) || []).filter(Boolean).length, ob = (agenda(barbero(b), f) || []).filter(Boolean).length;
      return oa - ob;
    })[0];
  }

  function libreAhora(bId, f, m, dur) {
    var mapa = inicios(bId, f, dur);
    return mapa[m] ? mapa[m] : null;
  }

  /* ── Estado de la reserva ──────────────────────────────── */
  var cli = leerCliente() || {};
  var E = { servicio: null, barbero: null, fecha: null, hora: null, asignado: null, nombre: cli.nombre || "", telefono: cli.telefono || "", paso: 1, tocado: {}, aviso: "", hecha: null, confirmarCancelar: null };
  var pasos = [
    { n: 1, etq: "Servicio", titulo: "Elige tu servicio" },
    { n: 2, etq: "Barbero", titulo: "Elige a tu barbero" },
    { n: 3, etq: "Fecha", titulo: "Elige el día" },
    { n: 4, etq: "Hora", titulo: "Elige la hora" },
    { n: 5, etq: "Datos", titulo: "Confirma tu cita" }
  ];
  function durActual() { var s = servicio(E.servicio); return s ? s.min : INT; }
  function completo(n) { return n === 1 ? !!E.servicio : n === 2 ? !!E.barbero : n === 3 ? !!E.fecha : n === 4 ? !!E.hora : false; }
  function primerPendiente() { for (var n = 1; n <= 4; n++) if (!completo(n)) return n; return 5; }

  /* revisa que lo elegido siga siendo posible; si no, lo suelta y avisa */
  function validar() {
    var hoy = ahora().fecha;
    if (E.fecha) {
      var fuera = E.fecha < hoy || difDias(hoy, E.fecha) >= (N.diasVisibles || 21);
      if (fuera || !horario(E.fecha) || !cuantos(E.barbero, E.fecha, durActual())) {
        if (!fuera && E.barbero && E.barbero !== "cualquiera" && horario(E.fecha)) {
          E.aviso = primerNombre(barbero(E.barbero)) + " no tiene turnos libres el " + fLargo(E.fecha) + ". Elige otro día.";
        }
        E.fecha = null; E.hora = null; E.asignado = null;
      }
    }
    if (E.fecha && E.hora) {
      var libres = libreAhora(E.barbero, E.fecha, aMin(E.hora), durActual());
      if (!libres) {
        E.aviso = "Las " + E.hora + " ya no alcanza para " + (servicio(E.servicio) ? servicio(E.servicio).nombre.toLowerCase() : "este servicio") + (E.barbero && E.barbero !== "cualquiera" ? " con " + primerNombre(barbero(E.barbero)) : "") + ". Elige otra hora.";
        E.hora = null; E.asignado = null;
      } else {
        E.asignado = E.barbero === "cualquiera" ? (libres.indexOf(E.asignado) >= 0 ? E.asignado : elegir(libres, E.fecha)) : E.barbero;
      }
    }
  }

  function abrir(pre) {
    pre = pre || {};
    if (E.hecha) { E.hecha = null; E.servicio = E.barbero = E.fecha = E.hora = E.asignado = null; }
    if (pre.servicio && servicio(pre.servicio)) E.servicio = pre.servicio;
    if (pre.barbero && (pre.barbero === "cualquiera" || barbero(pre.barbero))) { if (E.barbero !== pre.barbero) E.asignado = null; E.barbero = pre.barbero; }
    if (pre.fecha) { if (E.fecha !== pre.fecha) E.hora = null; E.fecha = pre.fecha; }
    if (pre.hora) E.hora = pre.hora;
    E.aviso = "";
    validar();
    E.paso = primerPendiente();
    pintar(true);
    var destino = window.innerWidth >= 1000 ? $("#reservar") : $("#bk-principal");
    if (destino) destino.scrollIntoView({ behavior: SUAVE ? "smooth" : "auto", block: "start" });
  }

  function irPaso(n, enfocar) {
    E.paso = n;
    pintar(enfocar !== false);
    var caja = $("#bk-principal");
    if (caja) {
      var r = caja.getBoundingClientRect(), cab = 80;
      if (r.top < cab - 4 || r.top > window.innerHeight * 0.5) caja.scrollIntoView({ behavior: SUAVE ? "smooth" : "auto", block: "start" });
    }
  }

  function avanzar() { E.aviso = E.aviso || ""; irPaso(primerPendiente()); }

  /* ── Dibujo de la reserva ──────────────────────────────── */
  var app = $("#bk-app");
  var anuncio;

  function pintar(enfocar) {
    if (!app) return;
    if (!app.dataset.listo) {
      app.dataset.listo = "1";
      app.innerHTML =
        '<div class="bk">' +
        '<div class="bk-caja bk-principal" id="bk-principal"><ol class="bk-pasos" aria-label="Pasos de la reserva"></ol><div class="bk-mini" aria-hidden="true"></div><div class="bk-cuerpo"></div></div>' +
        '<aside class="bk-caja bk-lado" aria-label="Resumen de tu cita"></aside>' +
        "</div>" +
        '<details class="bk-mias" hidden></details>' +
        '<div class="solo-lector" role="status" aria-live="polite" id="bk-anuncio"></div>';
      anuncio = $("#bk-anuncio");
    }
    pintarPasos();
    pintarMini();
    pintarLado();
    pintarMias();
    var cuerpo = $(".bk-cuerpo", app);
    cuerpo.innerHTML = E.hecha ? vistaExito() : [null, vistaServicio, vistaBarbero, vistaFecha, vistaHora, vistaDatos][E.paso]();
    if (E.paso === 5 && !E.hecha) revisarFormulario(false);
    var t = $("h3[tabindex]", cuerpo);
    if (anuncio) anuncio.textContent = E.hecha ? "Reserva confirmada. Código " + E.hecha.codigo : "Paso " + E.paso + " de 5: " + pasos[E.paso - 1].titulo;
    if (enfocar && t) try { t.focus({ preventScroll: true }); } catch (err) { t.focus(); }
  }

  function pintarPasos() {
    var ol = $(".bk-pasos", app);
    ol.innerHTML = pasos.map(function (p) {
      var actual = !E.hecha && E.paso === p.n, hecho = E.hecha || (completo(p.n) && !actual);
      var puede = !E.hecha && (hecho || p.n <= primerPendiente());
      return '<li><button type="button" data-ir="' + p.n + '"' + (actual ? ' aria-current="step"' : "") + (hecho ? ' class="hecho"' : "") + (puede ? "" : " disabled") + ">" +
        '<span class="num">' + (hecho ? ic("check") : p.n) + '</span><span class="etq">' + p.etq + "</span></button></li>";
    }).join("");
  }

  function textoBarbero() {
    if (!E.barbero) return "";
    if (E.barbero === "cualquiera") return E.asignado ? barbero(E.asignado).nombre + " (asignado)" : "Cualquier profesional";
    return barbero(E.barbero).nombre;
  }

  function pintarMini() {
    var s = servicio(E.servicio), partes = [];
    if (E.hecha) { $(".bk-mini", app).innerHTML = ""; return; }
    if (s) partes.push("<span><b>" + esc(s.nombre) + "</b> · " + precio(s.precio) + "</span>");
    if (E.barbero) partes.push("<span><b>" + esc(E.barbero === "cualquiera" && !E.asignado ? "Cualquier profesional" : primerNombre(barbero(E.asignado || E.barbero))) + "</b></span>");
    if (E.fecha) partes.push("<span><b>" + esc(fRel(E.fecha)) + "</b>" + (E.fecha <= sumar(ahora().fecha, 1) ? " · " + esc(fCorto(E.fecha)) : "") + "</span>");
    if (E.hora) partes.push("<span><b>" + E.hora + "</b></span>");
    $(".bk-mini", app).innerHTML = partes.join("");
  }

  function pintarLado() {
    var r = E.hecha, s = servicio(r ? r.servicio : E.servicio), fotoBarbero = barbero(E.asignado || E.barbero);
    var fila = function (dt, dd) { return "<div><dt>" + dt + "</dt><dd" + (dd ? "" : ' class="vacio"') + ">" + (dd ? esc(dd) : "Sin elegir") + "</dd></div>"; };
    $(".bk-lado", app).innerHTML =
      '<h4 class="t-condensada">' + (r ? "Cita confirmada" : "Tu cita") + "</h4>" +
      '<div class="bk-lado-foto">' + (s ? '<img src="' + img(s.img) + '" alt="">' : fotoBarbero ? '<img src="' + img(fotoBarbero.img) + '" alt="" style="object-position:50% 25%">' : "<span>Elige un servicio</span>") + "</div>" +
      "<dl>" +
      fila("Servicio", s ? s.nombre : "") +
      fila("Barbero", r ? barbero(r.barbero).nombre : textoBarbero()) +
      fila("Fecha", (r || E).fecha ? fRel((r || E).fecha) + ((r || E).fecha === ahora().fecha || fRel((r || E).fecha) === "Mañana" ? ", " + fCorto((r || E).fecha) : "") : "") +
      fila("Hora", (r || E).hora || "") +
      fila("Duración", s ? s.min + " min" : "") +
      "</dl>" +
      '<div class="bk-total"><span>Total a pagar en el local</span><b>' + (s ? precio(s.precio) : "—") + "</b></div>" +
      '<p class="bk-lado-nota">' + ic("info") + "<span>Sin anticipos ni registro. Pagas al terminar tu servicio.</span></p>";
  }

  function vistaCab(n, extra) {
    var p = pasos[n - 1];
    return '<div class="bk-cab"><div><small>Paso ' + n + " de 5</small>" +
      '<h3 class="t-condensada" tabindex="-1">' + p.titulo + "</h3></div>" +
      (n > 1 ? '<button class="bk-atras" type="button" data-ir="' + (n - 1) + '">' + ic("izq") + "Atrás</button>" : "") +
      (extra || "") + "</div>" + (E.aviso ? '<p class="bk-aviso" role="alert">' + ic("alerta") + "<span>" + esc(E.aviso) + "</span></p>" : "");
  }

  function botonSeguir(n) {
    return '<div style="margin-top:22px"><button class="btn btn--ancho" type="button" data-seguir="' + n + '"' + (completo(n) ? "" : " disabled") + ">Continuar " + ic("flecha", "ic-flecha") + "</button></div>";
  }

  function vistaServicio() {
    return '<div class="bk-paso">' + vistaCab(1) +
      '<div class="bk-opciones dos" role="radiogroup" aria-label="Servicios">' +
      N.servicios.map(function (s) {
        return '<label class="bk-op"><input type="radio" name="bk-servicio" value="' + esc(s.id) + '"' + (E.servicio === s.id ? " checked" : "") + ">" +
          '<span class="bk-op-in"><img class="bk-op-foto" src="' + img(s.img) + '" alt="" loading="lazy">' +
          '<span class="bk-op-txt"><b>' + esc(s.nombre) + "</b><span>" + s.min + " min</span></span>" +
          '<span class="bk-op-precio">' + precio(s.precio) + "</span>" +
          '<span class="bk-op-check">' + ic("check") + "</span></span></label>";
      }).join("") + "</div>" + botonSeguir(1) + "</div>";
  }

  function vistaBarbero() {
    var dur = durActual();
    var prox = function (bId) {
      var p = proximo(bId, dur);
      return p ? '<span class="verde">Próximo turno: ' + esc(fRel(p.fecha)) + " " + hm(p.min) + "</span>" : "<span>Sin turnos en los próximos días</span>";
    };
    var op = function (valor, foto, nombre, linea) {
      return '<label class="bk-op"><input type="radio" name="bk-barbero" value="' + valor + '"' + (E.barbero === valor ? " checked" : "") + ">" +
        '<span class="bk-op-in">' + foto + '<span class="bk-op-txt"><b>' + nombre + "</b>" + linea + "</span>" +
        '<span class="bk-op-check">' + ic("check") + "</span></span></label>";
    };
    return '<div class="bk-paso">' + vistaCab(2) +
      '<div class="bk-opciones dos" role="radiogroup" aria-label="Barberos">' +
      op("cualquiera", '<span class="bk-op-icono">' + ic("usuarios") + "</span>", "Cualquier profesional disponible", "<span>Te asignamos al primero libre</span>" + prox("cualquiera")) +
      N.barberos.map(function (b) {
        return op(esc(b.id), '<img class="bk-op-foto redonda" src="' + img(b.img) + '" alt="" loading="lazy">', esc(b.nombre), "<span>" + esc(b.cargo) + " · " + esc(b.especialidad) + "</span>" + prox(b.id));
      }).join("") + "</div>" + botonSeguir(2) + "</div>";
  }

  function vistaFecha() {
    var hoy = ahora().fecha, dur = durActual(), max = N.diasVisibles || 21;
    var inicio = sumar(hoy, -((dsem(hoy) + 6) % 7)); // lunes de esta semana
    var ultimo = sumar(hoy, max - 1);
    var fin = sumar(ultimo, (7 - dsem(ultimo)) % 7); // domingo de esa semana
    var total = difDias(inicio, fin) + 1, celdas = "", meses = {};
    for (var i = 0; i < total; i++) {
      var f = sumar(inicio, i), d = utc(f), clase = "bk-dia", txt, n = 0, dentro = f >= hoy && f <= ultimo;
      if (dentro) { meses[MESES[d.getUTCMonth()] + " " + d.getUTCFullYear()] = 1; n = horario(f) ? cuantos(E.barbero, f, dur) : 0; }
      if (!dentro) { clase += " fuera"; txt = ""; }
      else if (!n) { clase += " no"; txt = horario(f) ? "sin turnos libres" : "cerrado"; }
      else { if (n <= 4) clase += " pocos"; txt = n + (n === 1 ? " turno libre" : " turnos libres"); }
      if (f === hoy) clase += " hoy";
      celdas += '<label class="' + clase + '"' + (dentro ? "" : ' aria-hidden="true"') + '><input type="radio" name="bk-fecha" value="' + f + '"' +
        (E.fecha === f ? " checked" : "") + (dentro && n ? "" : " disabled") + ' aria-label="' + (f === hoy ? "Hoy, " : "") + fLargo(f) + (txt ? ", " + txt : "") + '"><span>' + d.getUTCDate() + "</span></label>";
    }
    var quien = E.barbero && E.barbero !== "cualquiera" ? " con " + primerNombre(barbero(E.barbero)) : "";
    return '<div class="bk-paso">' + vistaCab(3) +
      '<div class="bk-mes"><b>' + Object.keys(meses).join(" – ") + "</b>" +
      '<span class="bk-leyenda"><span><i></i>Libre</span><span><i class="pocos"></i>Pocos turnos</span></span></div>' +
      '<div class="bk-cal" role="radiogroup" aria-label="Días disponibles' + esc(quien) + '">' +
      ["L", "M", "X", "J", "V", "S", "D"].map(function (x) { return '<span class="bk-cal-dsem" aria-hidden="true">' + x + "</span>"; }).join("") +
      celdas + "</div>" +
      '<p class="bk-cal-nota">Domingos cerrado. Mostramos los próximos ' + max + " días" + esc(quien) + ".</p>" + botonSeguir(3) + "</div>";
  }

  function vistaHora() {
    var dur = durActual(), mapa = inicios(E.barbero, E.fecha, dur), ms = Object.keys(mapa).map(Number).sort(function (a, b) { return a - b; });
    var quien = E.barbero === "cualquiera" ? "Cualquier profesional" : barbero(E.barbero).nombre;
    var linea = '<p class="bk-resumen-linea"><span>' + ic("calendario") + esc(fRel(E.fecha) === "Hoy" || fRel(E.fecha) === "Mañana" ? fRel(E.fecha) + ", " + fLargo(E.fecha) : fLargo(E.fecha)) + "</span>" +
      "<span>" + ic("usuario") + esc(quien) + "</span><span>" + ic("reloj") + dur + " min</span></p>";
    if (!ms.length) {
      var sig = null;
      for (var d = 1; d < 21 && !sig; d++) { var f = sumar(E.fecha, d); if (cuantos(E.barbero, f, dur)) sig = f; }
      return '<div class="bk-paso">' + vistaCab(4) + linea + '<div class="bk-vacio"><p>Ya no quedan turnos libres este día.</p>' +
        (sig ? '<button class="btn btn--chico" type="button" data-fecha-sig="' + sig + '">Ver ' + esc(fLargo(sig)) + "</button>" : "") + "</div></div>";
    }
    var franjas = [["Mañana", 0, 720], ["Tarde", 720, 1020], ["Noche", 1020, 1440]];
    return '<div class="bk-paso">' + vistaCab(4) + linea +
      franjas.map(function (fr) {
        var lista = ms.filter(function (m) { return m >= fr[1] && m < fr[2]; });
        if (!lista.length) return "";
        return '<div class="bk-franja"><h4>' + fr[0] + '</h4><div class="bk-horas" role="radiogroup" aria-label="' + fr[0] + '">' +
          lista.map(function (m) {
            return '<label class="bk-hora"><input type="radio" name="bk-hora" value="' + hm(m) + '"' + (E.hora === hm(m) ? " checked" : "") + "><span>" + hm(m) + "</span></label>";
          }).join("") + "</div></div>";
      }).join("") + botonSeguir(4) + "</div>";
  }

  function filaRepaso(icono, etq, valor, ir) {
    return '<div class="bk-repaso-fila">' + ic(icono) + "<div><small>" + etq + "</small><b>" + esc(valor) + "</b></div>" +
      (ir ? '<button type="button" data-ir="' + ir + '" aria-label="Cambiar ' + etq.toLowerCase() + '">Cambiar</button>' : "") + "</div>";
  }

  function vistaDatos() {
    var s = servicio(E.servicio);
    return '<div class="bk-paso">' + vistaCab(5) +
      '<form class="bk-form" novalidate data-form>' +
      '<div class="fila">' +
      '<div class="bk-campo" data-campo="nombre"><label for="bk-nombre">Nombre y apellido</label>' +
      '<input id="bk-nombre" name="nombre" autocomplete="name" placeholder="Ej.: Juan Pérez" maxlength="60" value="' + esc(E.nombre) + '" aria-describedby="bk-nombre-msj">' +
      '<p class="ayuda" id="bk-nombre-ayuda">Así te recibimos al llegar.</p><p class="msj-error" id="bk-nombre-msj">' + ic("alerta") + "Escribe tu nombre (mínimo 2 letras).</p></div>" +
      '<div class="bk-campo" data-campo="telefono"><label for="bk-tel">Número de WhatsApp</label>' +
      '<input id="bk-tel" name="telefono" type="tel" inputmode="tel" autocomplete="tel" placeholder="Ej.: 099 123 4567" maxlength="20" value="' + esc(E.telefono) + '" aria-describedby="bk-tel-msj">' +
      '<p class="ayuda">Solo para tu reserva. Nada de publicidad.</p><p class="msj-error" id="bk-tel-msj">' + ic("alerta") + "Ingresa un celular de Ecuador, por ejemplo 099 123 4567.</p></div>" +
      "</div>" +
      '<div class="bk-repaso">' +
      filaRepaso("tijera", "Servicio", s.nombre + " · " + s.min + " min", 1) +
      filaRepaso("usuario", "Barbero", textoBarbero(), 2) +
      filaRepaso("calendario", "Fecha", fRel(E.fecha) === "Hoy" || fRel(E.fecha) === "Mañana" ? fRel(E.fecha) + ", " + fLargo(E.fecha) : cap(fLargo(E.fecha)), 3) +
      filaRepaso("reloj", "Hora", E.hora, 4) +
      '<div class="bk-total"><span>Total · pagas en el local</span><b>' + precio(s.precio) + "</b></div>" +
      "</div>" +
      '<div class="bk-confirmar"><button class="btn btn--ancho" type="submit" data-confirmar>Confirmar reserva</button>' +
      '<p data-falta>Completa tu nombre y WhatsApp para confirmar.</p></div>' +
      "</form></div>";
  }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  function telNormal(t) {
    var d = String(t || "").replace(/\D/g, "");
    if (d.indexOf("593") === 0) d = d.slice(3);
    if (d.charAt(0) === "0") d = d.slice(1);
    return /^9\d{8}$/.test(d) ? "+593" + d : null;
  }
  function telBonito(n) { var d = n.slice(4); return "0" + d.slice(0, 2) + " " + d.slice(2, 5) + " " + d.slice(5); }
  function nombreOk(t) { return /\p{L}.*\p{L}/u.test(String(t || "").trim()) && String(t).trim().length >= 2; }

  function revisarFormulario(mostrar) {
    var f = $("[data-form]", app);
    if (!f) return false;
    var okN = nombreOk(E.nombre), okT = !!telNormal(E.telefono);
    var cN = $('[data-campo="nombre"]', f), cT = $('[data-campo="telefono"]', f);
    var errN = !okN && (mostrar || E.tocado.nombre), errT = !okT && (mostrar || E.tocado.telefono);
    cN.classList.toggle("error", !!errN); cT.classList.toggle("error", !!errT);
    $("#bk-nombre", f).setAttribute("aria-invalid", errN ? "true" : "false");
    $("#bk-tel", f).setAttribute("aria-invalid", errT ? "true" : "false");
    var b = $("[data-confirmar]", f);
    if (!b.classList.contains("cargando")) b.disabled = !(okN && okT);
    var falta = $("[data-falta]", f);
    falta.textContent = okN && okT ? "Pagas en el local · Puedes cancelar desde «Mis reservas»" : "Completa tu nombre y WhatsApp para confirmar.";
    return okN && okT;
  }

  function codigoNuevo() {
    var abc = "ACDEFGHJKMNPQRTUVWXY34679", usados = leerReservas().map(function (r) { return r.codigo; }), c;
    do {
      c = (N.prefijoCodigo || "BK") + "-";
      for (var i = 0; i < 5; i++) c += abc.charAt(Math.floor(Math.random() * abc.length));
    } while (usados.indexOf(c) >= 0);
    return c;
  }

  function confirmar() {
    if (!revisarFormulario(true)) {
      var mal = $(".bk-campo.error input", app);
      if (mal) mal.focus();
      return;
    }
    var b = $("[data-confirmar]", app);
    b.classList.add("cargando"); b.disabled = true; b.setAttribute("aria-busy", "true");
    if (anuncio) anuncio.textContent = "Confirmando tu reserva…";
    setTimeout(function () {
      validar();
      if (!E.hora) { E.paso = 4; pintar(true); return; }
      var r = {
        codigo: codigoNuevo(), servicio: E.servicio, barbero: E.asignado || E.barbero, cualquiera: E.barbero === "cualquiera",
        fecha: E.fecha, hora: E.hora, nombre: E.nombre.trim().replace(/\s+/g, " "), telefono: telNormal(E.telefono),
        creada: new Date().toISOString(), estado: "confirmada", demo: true
      };
      var lista = leerReservas(); lista.push(r); guardarReservas(lista);
      guardarCliente({ nombre: r.nombre, telefono: E.telefono });
      E.hecha = r; E.aviso = "";
      pintar(true);
      refrescarPagina();
      var caja = $("#bk-principal");
      if (caja && caja.getBoundingClientRect().top < 60) caja.scrollIntoView({ behavior: SUAVE ? "smooth" : "auto", block: "start" });
    }, 900);
  }

  function mensajeWA(r) {
    var s = servicio(r.servicio), b = barbero(r.barbero);
    return "Hola, " + N.nombre + ". Te escribo para confirmar mi reserva:\n" +
      "• Código: " + r.codigo + "\n" +
      "• Servicio: " + s.nombre + " (" + precio(s.precio) + ")\n" +
      "• Barbero: " + b.nombre + "\n" +
      "• Fecha: " + fLargo(r.fecha) + "\n" +
      "• Hora: " + r.hora + "\n" +
      "• Nombre: " + r.nombre;
  }
  function linkWA(texto) {
    var num = String(N.whatsapp || "").replace(/\D/g, "");
    return "https://wa.me/" + num + "?text=" + encodeURIComponent(texto);
  }

  function vistaExito() {
    var r = E.hecha, s = servicio(r.servicio), b = barbero(r.barbero);
    return '<div class="bk-exito">' +
      '<div class="bk-exito-check">' + ic("check") + "</div>" +
      '<h3 class="t-condensada" tabindex="-1">Reserva confirmada</h3>' +
      "<p>Te esperamos, " + esc(r.nombre.split(" ")[0]) + ". Llega 5 minutos antes; si no puedes venir, cancela desde «Mis reservas».</p>" +
      '<div class="bk-codigo"><small>Código de reserva</small><b>' + r.codigo + "</b></div>" +
      '<div class="bk-repaso">' +
      filaRepaso("tijera", "Servicio", s.nombre + " · " + s.min + " min") +
      filaRepaso("usuario", "Barbero", b.nombre + (r.cualquiera ? " (asignado)" : "")) +
      filaRepaso("calendario", "Fecha", cap(fLargo(r.fecha))) +
      filaRepaso("reloj", "Hora", r.hora) +
      filaRepaso("celular", "A nombre de", r.nombre + " · " + telBonito(r.telefono)) +
      '<div class="bk-total"><span>Total · pagas en el local</span><b>' + precio(s.precio) + "</b></div>" +
      "</div>" +
      '<div class="bk-exito-botones">' +
      '<a class="btn" href="' + esc(linkWA(mensajeWA(r))) + '" target="_blank" rel="noopener">' + ic("chat") + "Enviar por WhatsApp</a>" +
      '<button class="btn btn--linea" type="button" data-ics="' + r.codigo + '">' + ic("descargar") + "Agregar al calendario</button>" +
      "</div>" +
      '<button class="enlace" type="button" data-nueva>Hacer otra reserva</button>' +
      '<div class="bk-nota-demo">' + ic("info") + "<p><b>Modo demostración.</b> La reserva quedó guardada " + (guardaLocal ? "solo en este navegador" : "solo mientras tengas abierta esta página") +
      ". No se envió ningún mensaje: el botón de WhatsApp abre la app con el texto listo para que tú decidas si lo envías.</p></div>" +
      "</div>";
  }

  function pintarMias() {
    var d = $(".bk-mias", app), hoy = ahora().fecha;
    var lista = leerReservas().filter(function (r) { return r.estado === "confirmada" && r.fecha >= hoy; })
      .sort(function (a, b) { return (a.fecha + a.hora).localeCompare(b.fecha + b.hora); });
    if (!lista.length) { d.hidden = true; d.innerHTML = ""; return; }
    var abierto = d.open;
    d.hidden = false;
    d.innerHTML = "<summary>" + ic("der") + "Mis reservas en este dispositivo (" + lista.length + ")</summary><ul>" +
      lista.map(function (r) {
        var s = servicio(r.servicio), b = barbero(r.barbero);
        var acciones = E.confirmarCancelar === r.codigo
          ? "<span>¿Cancelar esta cita?</span><button type=\"button\" class=\"peligro\" data-cancelar-si=\"" + r.codigo + "\">Sí, cancelar</button><button type=\"button\" data-cancelar-no>No</button>"
          : '<button type="button" data-cancelar="' + r.codigo + '">Cancelar</button>';
        return "<li><div><b>" + esc(s ? s.nombre : r.servicio) + " · " + esc(b ? b.nombre : "") + "</b><span>" + esc(cap(fRel(r.fecha) === "Hoy" || fRel(r.fecha) === "Mañana" ? fRel(r.fecha) + ", " + fLargo(r.fecha) : fLargo(r.fecha))) + " · " + r.hora + "</span><code>" + r.codigo + "</code></div>" +
          '<div class="acciones">' + acciones + "</div></li>";
      }).join("") + "</ul>";
    d.open = abierto || !!E.confirmarCancelar;
  }

  function descargarICS(codigo) {
    var r = leerReservas().filter(function (x) { return x.codigo === codigo; })[0];
    if (!r) return;
    var s = servicio(r.servicio), b = barbero(r.barbero);
    var off = desfase(r.fecha); // minutos que hay que sumar a la hora local para pasar a UTC
    var ini = new Date(utc(r.fecha).getTime() + (aMin(r.hora) + off) * 6e4), fin = new Date(ini.getTime() + s.min * 6e4);
    var z = function (d) { return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); };
    var t = function (x) { return String(x).replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n"); };
    var ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DEWAN Bookings//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
      "UID:" + r.codigo + "@dewansas.com", "DTSTAMP:" + z(new Date()), "DTSTART:" + z(ini), "DTEND:" + z(fin),
      "SUMMARY:" + t(s.nombre + " · " + N.nombre), "LOCATION:" + t(N.direccion + ", " + N.ciudad),
      "DESCRIPTION:" + t("Barbero: " + b.nombre + "\nCódigo: " + r.codigo + "\nTotal: " + precio(s.precio) + " (pagas en el local)"),
      "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:" + t("Tu cita en " + N.nombre), "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    a.download = "reserva-" + r.codigo + ".ics";
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  function desfase(f) {
    try {
      var d = utc(f); d.setUTCHours(12);
      var p = {};
      new Intl.DateTimeFormat("en-CA", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      return 12 * 60 - (+p.hour * 60 + +p.minute);
    } catch (err) { return 300; }
  }

  /* ── Eventos de la reserva ─────────────────────────────── */
  var ultimoToque = 0;
  if (app) {
    app.addEventListener("pointerdown", function () { ultimoToque = Date.now(); });
    app.addEventListener("change", function (ev) {
      var t = ev.target, conToque = Date.now() - ultimoToque < 1200;
      if (!t.name) return;
      E.aviso = "";
      if (t.name === "bk-servicio") E.servicio = t.value;
      else if (t.name === "bk-barbero") { if (E.barbero !== t.value) { E.barbero = t.value; E.asignado = null; } }
      else if (t.name === "bk-fecha") { if (E.fecha !== t.value) { E.fecha = t.value; E.hora = null; E.asignado = null; } }
      else if (t.name === "bk-hora") E.hora = t.value;
      else return;
      validar();
      if (conToque) setTimeout(avanzar, 180);
      else { pintarPasos(); pintarMini(); pintarLado(); var s = $("[data-seguir]", app); if (s) s.disabled = false; }
    });
    app.addEventListener("click", function (ev) {
      var b = ev.target.closest("button, a");
      if (!b || !app.contains(b)) return;
      if (b.dataset.ir) { E.aviso = ""; irPaso(+b.dataset.ir); }
      else if (b.dataset.seguir) { E.aviso = ""; avanzar(); }
      else if (b.dataset.fechaSig) { E.fecha = b.dataset.fechaSig; E.hora = null; pintar(true); }
      else if (b.hasAttribute("data-nueva")) { E.hecha = null; E.servicio = E.barbero = E.fecha = E.hora = E.asignado = null; E.paso = 1; pintar(true); }
      else if (b.dataset.ics) descargarICS(b.dataset.ics);
      else if (b.dataset.cancelar) { E.confirmarCancelar = b.dataset.cancelar; pintarMias(); var si = $("[data-cancelar-si]", app); if (si) si.focus(); }
      else if (b.hasAttribute("data-cancelar-no")) { E.confirmarCancelar = null; pintarMias(); }
      else if (b.dataset.cancelarSi) {
        var lista = leerReservas().map(function (r) { if (r.codigo === b.dataset.cancelarSi) r.estado = "cancelada"; return r; });
        guardarReservas(lista); E.confirmarCancelar = null;
        if (anuncio) anuncio.textContent = "Reserva cancelada. El horario quedó libre.";
        validar(); pintar(false); refrescarPagina();
      }
    });
    app.addEventListener("input", function (ev) {
      if (ev.target.id === "bk-nombre") E.nombre = ev.target.value;
      else if (ev.target.id === "bk-tel") E.telefono = ev.target.value;
      else return;
      revisarFormulario(false);
    });
    app.addEventListener("focusout", function (ev) {
      if (ev.target.id === "bk-nombre" && E.nombre) E.tocado.nombre = true;
      else if (ev.target.id === "bk-tel" && E.telefono) E.tocado.telefono = true;
      else return;
      revisarFormulario(false);
    });
    app.addEventListener("submit", function (ev) { ev.preventDefault(); confirmar(); });
    pintar(false);
  }

  /* ── Página: botones «Reservar», disponibilidad, turno en vivo ── */
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest("[data-reservar]");
    if (a) {
      ev.preventDefault();
      cerrarMenu();
      var visor = $("#visor");
      if (visor && visor.open) visor.close();
      abrir({ servicio: a.dataset.servicio, barbero: a.dataset.barbero, fecha: a.dataset.fecha, hora: a.dataset.hora });
      return;
    }
    var d = ev.target.closest("[data-disponibilidad]");
    if (d) { ev.preventDefault(); verDisponibilidad(d); }
  });

  function verDisponibilidad(boton) {
    var b = barbero(boton.dataset.disponibilidad), panel = document.getElementById("disp-" + b.id);
    if (!panel) return;
    var abrirlo = panel.hidden;
    panel.hidden = !abrirlo;
    boton.setAttribute("aria-expanded", abrirlo ? "true" : "false");
    boton.textContent = abrirlo ? "Ocultar disponibilidad" : "Ver disponibilidad";
    if (abrirlo) pintarDisponibilidad(b, panel);
  }
  function pintarDisponibilidad(b, panel) {
    var hoy = ahora().fecha, dias = [], dur = INT;
    for (var d = 0; d < 14 && dias.length < 2; d++) {
      var f = sumar(hoy, d), ms = iniciosBarbero(b, f, dur);
      if (ms.length) dias.push({ f: f, ms: ms.slice(0, 8), total: ms.length });
    }
    panel.innerHTML = dias.length ? dias.map(function (x) {
      return '<div class="disp-dia"><span>' + esc(fRel(x.f) === "Hoy" || fRel(x.f) === "Mañana" ? fRel(x.f) + " · " + fCorto(x.f) : fRel(x.f)) + " · " + x.total + " libres</span><div class=\"disp-horas\">" +
        x.ms.map(function (m) {
          return '<button type="button" data-reservar data-barbero="' + b.id + '" data-fecha="' + x.f + '" data-hora="' + hm(m) + '" aria-label="Reservar con ' + esc(primerNombre(b)) + " el " + fLargo(x.f) + " a las " + hm(m) + '">' + hm(m) + "</button>";
        }).join("") + "</div></div>";
    }).join("") + '<p class="disp-nota">Toca una hora para reservarla con ' + esc(primerNombre(b)) + ".</p>"
      : '<p class="disp-nota">Sin turnos libres en los próximos días.</p>';
  }

  function refrescarPagina() {
    var p = proximo("cualquiera", INT);
    var vivo = $("[data-turno-vivo]"), etq = $("[data-turno-etq]"), txt = $("[data-turno-txt]");
    var bEtq = $("[data-barra-etq]"), bTxt = $("[data-barra-txt]");
    if (p && vivo && etq && txt) {
      var b = barbero(p.barbero);
      etq.textContent = "Próximo turno disponible";
      txt.textContent = fRel(p.fecha) + " · " + hm(p.min) + " con " + b.nombre;
      vivo.dataset.barbero = b.id; vivo.dataset.fecha = p.fecha; vivo.dataset.hora = hm(p.min);
      vivo.setAttribute("aria-label", "Reservar el próximo turno: " + fRel(p.fecha) + " a las " + hm(p.min) + " con " + b.nombre);
    }
    if (p && bEtq && bTxt) { bEtq.textContent = "Próximo turno"; bTxt.textContent = fRel(p.fecha) + " " + hm(p.min) + " · " + primerNombre(barbero(p.barbero)); }
    $$(".disponibilidad").forEach(function (panel) {
      if (!panel.hidden) pintarDisponibilidad(barbero(panel.id.replace("disp-", "")), panel);
    });
    // horario de hoy y «abierto ahora»
    var ya = ahora(), dia = dsem(ya.fecha), h = horario(ya.fecha);
    $$("[data-horario] [data-dias]").forEach(function (fila) { fila.classList.toggle("hoy", fila.dataset.dias.split(",").indexOf(String(dia)) >= 0); });
    var sello = $("[data-abierto]"), sTxt = $("[data-abierto-txt]");
    if (sello && sTxt) {
      var abierto = h && ya.min >= h.ini && ya.min < h.fin;
      sello.classList.toggle("abierto", !!abierto);
      if (abierto) sTxt.textContent = "Abierto ahora · cierra " + hm(h.fin);
      else {
        for (var d = h && ya.min < h.ini ? 0 : 1; d < 8; d++) {
          var f = sumar(ya.fecha, d), hh = horario(f);
          if (hh) { sTxt.textContent = "Cerrado · abre " + (d === 0 ? "hoy" : d === 1 ? "mañana" : DIAS[dsem(f)]) + " " + hm(hh.ini); break; }
        }
      }
    }
  }
  refrescarPagina();
  setInterval(function () { cacheBase = {}; refrescarPagina(); if (app && !E.hecha && E.paso >= 3 && E.paso <= 4 && !(document.activeElement && document.activeElement.closest(".bk-cuerpo"))) pintar(false); }, 60000);
  $$("[data-disponibilidad]").forEach(function (b) { b.setAttribute("role", "button"); b.setAttribute("aria-expanded", "false"); });

  /* ── Cabecera, menú del celular y barra de reserva ─────── */
  var cab = $("#cabecera"), barra = $("#barra-reserva"), panelMenu = $("#panel-menu"), botonMenu = $("[data-menu-abrir]");
  var pendiente = false;
  function alDesplazar() {
    pendiente = false;
    if (cab) cab.classList.toggle("solida", window.scrollY > 30);
  }
  window.addEventListener("scroll", function () { if (!pendiente) { pendiente = true; requestAnimationFrame(alDesplazar); } }, { passive: true });
  alDesplazar();

  function abrirMenu() {
    if (!panelMenu) return;
    panelMenu.classList.add("abierto");
    if (botonMenu) botonMenu.setAttribute("aria-expanded", "true");
    document.documentElement.style.overflow = "hidden";
    var x = $("[data-menu-cerrar]", panelMenu); if (x) x.focus();
  }
  function cerrarMenu() {
    if (!panelMenu || !panelMenu.classList.contains("abierto")) return;
    panelMenu.classList.remove("abierto");
    if (botonMenu) { botonMenu.setAttribute("aria-expanded", "false"); }
    document.documentElement.style.overflow = "";
  }
  if (botonMenu) botonMenu.addEventListener("click", abrirMenu);
  if (panelMenu) panelMenu.addEventListener("click", function (ev) { if (ev.target.closest("[data-menu-cerrar]") && !ev.target.closest("[data-reservar]")) cerrarMenu(); });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") cerrarMenu(); });

  if (barra && "IntersectionObserver" in window) {
    var zonaReserva = $("#reservar");
    if (zonaReserva) new IntersectionObserver(function (es) { barra.classList.toggle("oculta", es[0].isIntersecting); }, { rootMargin: "0px 0px -35% 0px" }).observe(zonaReserva);
  }

  /* ── Visor de fotos de la galería ──────────────────────── */
  var visor = $("#visor"), vImg = $("#visor-img"), vTit = $("#visor-tit"), vSub = $("#visor-sub"), vCont = $("#visor-cont"), vRes = $("#visor-reservar");
  var fotos = $$("[data-galeria]"), actual = 0;
  if (visor && typeof visor.showModal === "function" && vImg) {
    var mostrar = function (i) {
      actual = (i + fotos.length) % fotos.length;
      var a = fotos[actual], g = N.galeria[actual] || {}, b = barbero(g.barbero);
      vImg.src = a.getAttribute("href"); vImg.alt = (a.querySelector("img") || {}).alt || "";
      vTit.textContent = g.titulo || ""; vSub.textContent = b ? "por " + b.nombre : "";
      vCont.textContent = (actual + 1) + " / " + fotos.length;
      if (vRes) { vRes.dataset.servicio = g.servicio || ""; vRes.dataset.barbero = g.barbero || ""; }
      var sig = fotos[(actual + 1) % fotos.length]; if (sig) { var pre = new Image(); pre.src = sig.getAttribute("href"); }
    };
    fotos.forEach(function (a, i) { a.addEventListener("click", function (ev) { ev.preventDefault(); mostrar(i); visor.showModal(); }); });
    visor.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-visor], [data-visor-cerrar]");
      if (b && b.hasAttribute("data-visor-cerrar")) visor.close();
      else if (b) mostrar(actual + +b.dataset.visor);
      else if (ev.target.classList.contains("visor-foto")) visor.close();
    });
    visor.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowRight") mostrar(actual + 1);
      else if (ev.key === "ArrowLeft") mostrar(actual - 1);
    });
    var x0 = null;
    visor.addEventListener("pointerdown", function (ev) { x0 = ev.clientX; });
    visor.addEventListener("pointerup", function (ev) {
      if (x0 === null) return;
      var dx = ev.clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) mostrar(actual + (dx < 0 ? 1 : -1));
    });
  }

  window.DewanBookings = { abrir: abrir, estado: E, proximo: proximo };
})();
