/* DEWAN Bookings · motor de reservas v2 (página pública)
   Lee la ficha del negocio de <script id="bk-negocio"> y arma: reserva en 5 pasos, disponibilidad,
   «Mis reservas», visor de fotos, menú del celular y barra de reserva.
   v2: las reglas de agenda vienen del núcleo (nucleo-v1.js) y las reservas van al servidor de la demo (conexion-v1.js),
   así una reserva hecha en cualquier celular aparece en el panel del negocio. Sin conexión, sigue funcionando en este navegador.
   MODO DEMO: la agenda ocupada es simulada (siempre la misma para cada día y barbero). */
(function () {
  "use strict";

  var nodoFicha = document.getElementById("bk-negocio");
  if (!nodoFicha) return;
  var N;
  try { N = JSON.parse(nodoFicha.textContent); } catch (err) { return; }

  var K = DewanNucleo.crear(N);           // fechas, agenda y reglas (mismo código que el panel y n8n)
  var C = DewanConexion.crear(K);         // servidor de reservas (o este navegador si no hay conexión)
  var INT = K.INT;
  var DIAS = K.DIAS, MESES = K.MESES;
  var SUAVE = !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ic = function (n, c) { return '<svg class="ic' + (c ? " " + c : "") + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
  var precio = K.precio, img = K.img, servicio = K.servicio, barbero = K.barbero, primerNombre = K.primerNombre;
  var ahora = K.ahora, utc = K.utc, sumar = K.sumar, dsem = K.dsem, difDias = K.difDias, aMin = K.aMin, hm = K.hm;
  var fLargo = K.fLargo, fCorto = K.fCorto, fRel = K.fRel, horario = K.horario, cap = K.cap;
  var iniciosBarbero = K.iniciosBarbero, inicios = K.inicios, cuantos = K.cuantos, proximo = K.proximo, elegir = K.elegir;
  var telNormal = K.telNormal, telBonito = K.telBonito, nombreOk = K.nombreOk;
  function libreAhora(bId, f, m, dur) { return K.libres(bId, f, m, dur); }
  function leerCliente() { return C.leerCliente(); }
  function guardarCliente(c) { C.guardarCliente(c); }
  var ultimaCarga = 0;
  function recargar() { ultimaCarga = Date.now(); return C.cargar(); }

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
    if ((n === 3 || n === 4) && Date.now() - ultimaCarga > 20000) recargar(); // horas frescas antes de elegir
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


  function confirmar() {
    if (!revisarFormulario(true)) {
      var mal = $(".bk-campo.error input", app);
      if (mal) mal.focus();
      return;
    }
    var b = $("[data-confirmar]", app);
    b.classList.add("cargando"); b.disabled = true; b.setAttribute("aria-busy", "true");
    if (anuncio) anuncio.textContent = "Confirmando tu reserva…";
    var t0 = Date.now();
    C.reservar({ servicio: E.servicio, barbero: E.barbero, fecha: E.fecha, hora: E.hora, nombre: E.nombre, telefono: E.telefono }).then(function (j) {
      setTimeout(function () {
        if (!j.ok) {
          // el servidor dice que esa hora ya se ocupó (o faltó algo): volvemos al paso que corresponde con el aviso
          E.aviso = j.mensaje || "No pudimos guardar tu reserva. Intenta otra vez.";
          if (j.error === "ocupado" || j.error === "fecha") { E.hora = null; E.asignado = null; if (j.error === "fecha") E.fecha = null; }
          validar(); E.paso = primerPendiente(); pintar(true); refrescarPagina();
          return;
        }
        guardarCliente({ nombre: j.reserva.nombre, telefono: E.telefono });
        E.hecha = j.reserva; E.sinServidor = !!j.sinServidor; E.aviso = "";
        pintar(true);
        refrescarPagina();
        var caja = $("#bk-principal");
        if (caja && caja.getBoundingClientRect().top < 60) caja.scrollIntoView({ behavior: SUAVE ? "smooth" : "auto", block: "start" });
      }, Math.max(0, 700 - (Date.now() - t0)));
    });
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
      '<div class="bk-nota-demo">' + ic("info") + "<p><b>Demostración.</b> " + (E.sinServidor
        ? "Sin conexión con la barbería: la reserva quedó guardada solo en este navegador."
        : "La reserva ya aparece en el panel de la barbería y se borra sola en 3 días.") +
      " El botón de WhatsApp abre la app con el mensaje listo; al enviarlo, el asistente de la barbería te responde con tu cita.</p></div>" +
      "</div>";
  }

  function pintarMias() {
    var d = $(".bk-mias", app), hoy = ahora().fecha;
    var lista = C.mias().filter(function (r) { return r.fecha >= hoy && (r.estado !== "cancelada" || r.canceladaPor === "negocio"); })
      .sort(function (a, b) { return (a.fecha + a.hora).localeCompare(b.fecha + b.hora); });
    if (!lista.length) { d.hidden = true; d.innerHTML = ""; return; }
    var abierto = d.open;
    d.hidden = false;
    d.innerHTML = "<summary>" + ic("der") + "Mis reservas en este dispositivo (" + lista.length + ")</summary><ul>" +
      lista.map(function (r) {
        var s = servicio(r.servicio), b = barbero(r.barbero);
        var acciones = r.estado === "cancelada" ? '<span class="mia-cancelada">Cancelada por la barbería</span>'
          : r.estado === "atendida" ? "<span>Atendida</span>"
          : E.confirmarCancelar === r.codigo
          ? "<span>¿Cancelar esta cita?</span><button type=\"button\" class=\"peligro\" data-cancelar-si=\"" + r.codigo + "\">Sí, cancelar</button><button type=\"button\" data-cancelar-no>No</button>"
          : '<button type="button" data-cancelar="' + r.codigo + '">Cancelar</button>';
        return "<li><div><b>" + esc(s ? s.nombre : r.servicio) + " · " + esc(b ? b.nombre : "") + "</b><span>" + esc(cap(fRel(r.fecha) === "Hoy" || fRel(r.fecha) === "Mañana" ? fRel(r.fecha) + ", " + fLargo(r.fecha) : fLargo(r.fecha))) + " · " + r.hora + "</span><code>" + r.codigo + "</code></div>" +
          '<div class="acciones">' + acciones + "</div></li>";
      }).join("") + "</ul>";
    d.open = abierto || !!E.confirmarCancelar;
  }

  function descargarICS(codigo) {
    var r = C.mias().filter(function (x) { return x.codigo === codigo; })[0];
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
        var codigo = b.dataset.cancelarSi;
        b.disabled = true; b.textContent = "Cancelando…";
        C.cancelar(codigo).then(function (j) {
          E.confirmarCancelar = null;
          if (anuncio) anuncio.textContent = j.ok ? "Reserva cancelada. El horario quedó libre." : (j.mensaje || "No pudimos cancelar.");
          validar(); pintar(false); refrescarPagina();
        });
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

  /* ── Datos del servidor: al abrir y cada vez que cambian (otra pestaña, el panel u otro celular) ── */
  C.alCambiar(function () {
    refrescarPagina();
    if (!app || E.hecha) { if (app) pintarMias(); return; }
    var escribiendo = document.activeElement && document.activeElement.closest && document.activeElement.closest(".bk-cuerpo input");
    validar();
    if (!escribiendo && E.paso >= 2 && E.paso <= 4) pintar(false); else { pintarPasos(); pintarMini(); pintarLado(); pintarMias(); }
  });
  recargar().then(function () { return C.refrescarMias(); }).then(function () { if (app) pintarMias(); });
  C.vigilar(45000);
  setInterval(function () { refrescarPagina(); if (app && !E.hecha && E.paso >= 3 && E.paso <= 4 && !(document.activeElement && document.activeElement.closest(".bk-cuerpo"))) pintar(false); }, 60000);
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
