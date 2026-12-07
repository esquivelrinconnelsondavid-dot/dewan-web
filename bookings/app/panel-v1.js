/* DEWAN Bookings · panel del negocio v1
   Agenda del día por barbero, reservas en línea que llegan con aviso, estados (llegó / atendido / no vino),
   cancelar, agendar al que llega o llama y bloquear horas. Usa el núcleo (agenda) y la conexión (servidor o este equipo).
   Clave del negocio: ?k= en la URL (se guarda en la pestaña y se borra de la barra). Sin clave = solo mirar. */
(function () {
  "use strict";

  var nodo = document.getElementById("bk-negocio");
  var app = document.getElementById("pn-app");
  if (!nodo || !app || !window.DewanNucleo || !window.DewanConexion) return;
  var N;
  try { N = JSON.parse(nodo.textContent); } catch (err) { return; }
  var K = DewanNucleo.crear(N);
  var INT = K.INT, FILA = 52;

  /* ── Clave del negocio ── */
  var SS = "dewan-bookings:" + N.id + ":clave";
  var params = new URLSearchParams(location.search);
  var clave = params.get("k") || "";
  try { if (clave) sessionStorage.setItem(SS, clave); else clave = sessionStorage.getItem(SS) || ""; } catch (err) { /* sin memoria de pestaña */ }
  if (params.has("k")) {
    params.delete("k");
    try { history.replaceState(null, "", location.pathname + (params.toString() ? "?" + params.toString() : "") + location.hash); } catch (err) { /* nada */ }
  }
  var C = DewanConexion.crear(K, { clave: clave });
  var PUEDE = !!clave;
  var EMBEBIDO = (function () { try { return window.top !== window.self; } catch (err) { return true; } })();

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ic = function (n, c) { return '<svg class="ic' + (c ? " " + c : "") + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
  var hm = K.hm;

  var ORIGEN = { web: ["globo", "Página web"], whatsapp: ["chat", "WhatsApp"], local: ["tienda", "En el local"] };
  var ESTADO = { confirmada: "Confirmada", llego: "Llegó", atendida: "Atendido", novino: "No vino", cancelada: "Cancelada" };
  var celular = window.matchMedia ? matchMedia("(max-width: 759px)") : { matches: false };

  function primerDiaAbierto() {
    var hoy = K.ahora().fecha;
    for (var d = 0; d < 8; d++) { var f = K.sumar(hoy, d); if (K.horario(f)) return f; }
    return hoy;
  }
  var S = { vista: "agenda", fecha: primerDiaAbierto(), filtro: "todos", cajon: null, form: null, vistos: null, sinVer: 0,
    confirmar: null, reiniciar: false, desplazado: {}, cargando: false };
  var TITULO = document.title;

  /* ── Utilidades ── */
  function origen(o) { var x = ORIGEN[o] || ORIGEN.web; return { ic: x[0], txt: x[1] }; }
  function chipOrigen(o, soloIcono) { var x = origen(o); return '<span class="pn-chip pn-org org-' + esc(o || "web") + '" title="' + x.txt + '">' + ic(x.ic) + (soloIcono ? "" : x.txt) + "</span>"; }
  function chipEstado(e) { return '<span class="pn-chip est-' + esc(e) + '">' + (ESTADO[e] || e) + "</span>"; }
  function esNueva(r) { var t = Date.parse(r && r.creada); return !!t && Date.now() - t < 30 * 60000; }
  function hace(iso) {
    var t = Date.parse(iso); if (!t) return "";
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "hace un momento";
    if (m < 60) return "hace " + m + " min";
    if (m < 24 * 60) return "hace " + Math.round(m / 60) + " h";
    return "hace " + Math.round(m / 1440) + " d";
  }
  function telWa(t) { return String(t || "").replace(/\D/g, ""); }
  function diaDe(f) { return K.citasDia(f); }
  function activas(dia) {
    var out = [];
    dia.forEach(function (d) {
      d.citas.forEach(function (c) { if ((c.tipo === "sim" || c.tipo === "reserva") && c.estado !== "cancelada") out.push(Object.assign({ b: d.barbero }, c)); });
    });
    return out.sort(function (a, b) { return a.ini - b.ini; });
  }
  function buscar(clave, f) {
    var dia = diaDe(f);
    for (var i = 0; i < dia.length; i++) for (var j = 0; j < dia[i].citas.length; j++) if (dia[i].citas[j].clave === clave) return { c: dia[i].citas[j], b: dia[i].barbero, f: f };
    return null;
  }

  /* ── Vista: agenda ── */
  function vistaAgenda() {
    var f = S.fecha, h = K.horario(f), hoy = K.ahora().fecha;
    var cab = '<div class="pn-cab"><div class="pn-fecha">' +
      '<button class="pn-btn pn-icono" type="button" data-dia="-1" aria-label="Día anterior">' + ic("izq") + "</button>" +
      '<button class="pn-btn" type="button" data-dia="hoy"' + (f === hoy ? " disabled" : "") + ">Hoy</button>" +
      '<button class="pn-btn pn-icono" type="button" data-dia="1" aria-label="Día siguiente">' + ic("der") + "</button>" +
      '<h1 class="t-cond">' + esc(K.fCompleta(f)) + "</h1>" +
      '<span class="pn-dia-estado' + (h ? "" : " cerrado") + '"><i></i>' + (h ? "Abierto " + hm(h.ini) + " – " + hm(h.fin) : "Cerrado") + "</span>" +
      '</div><div class="pn-cab-der"><button class="pn-btn pn-btn--negro" type="button" data-nueva' + (PUEDE && h ? "" : " disabled") + ">" + ic("plus") + "Nueva cita</button></div></div>";
    if (!h) {
      var sig = null;
      for (var d = 1; d < 8 && !sig; d++) if (K.horario(K.sumar(f, d))) sig = K.sumar(f, d);
      return cab + '<div class="pn-vacio">' + ic("calendario") + "<p><b>" + esc(K.cap(K.DIAS[K.dsem(f)])) + " cerrado.</b> Ese día nadie puede reservar en la página ni por WhatsApp.</p>" +
        (sig ? '<button class="pn-btn pn-btn--negro" type="button" data-ir-fecha="' + sig + '">Ver ' + esc(K.fLargo(sig)) + "</button>" : "") + "</div>";
    }
    var dia = diaDe(f);
    return cab + kpis(dia, f, h) + (celular.matches ? lista(dia, f, h) : grilla(dia, f, h)) +
      (PUEDE ? '<div class="pn-flotante"><button class="pn-btn pn-btn--negro pn-btn--ancho pn-btn--grande" type="button" data-nueva>' + ic("plus") + "Nueva cita</button></div>" : "");
  }

  function kpis(dia, f, h) {
    var ya = K.ahora(), hoy = ya.fecha, lista = activas(dia);
    var atendidas = lista.filter(function (c) { return c.estado === "atendida"; }).length;
    var pendientes = lista.filter(function (c) { return c.estado === "confirmada" || c.estado === "llego"; }).length;
    var enLinea = lista.filter(function (c) { return c.origen === "web" || c.origen === "whatsapp"; });
    var wa = enLinea.filter(function (c) { return c.origen === "whatsapp"; }).length;
    var plata = lista.reduce(function (t, c) { return t + (c.estado === "novino" ? 0 : c.servicio.precio); }, 0);
    var total = 0, ocup = 0;
    dia.forEach(function (d) {
      if (!d.abierto) return;
      total += (h.fin - h.ini) / INT;
      d.citas.forEach(function (c) {
        if (c.tipo === "almuerzo") total -= c.bloques;
        else if (c.tipo === "bloqueo" || c.estado !== "cancelada") ocup += c.bloques;
      });
    });
    var pct = total > 0 ? Math.round(ocup / total * 100) : 0;
    var prox = null, etqProx = "Próxima cita";
    if (f === hoy) prox = lista.filter(function (c) { return c.ini >= ya.min && (c.estado === "confirmada" || c.estado === "llego"); })[0];
    else if (f > hoy) { prox = lista[0]; etqProx = "Primera cita"; }
    return '<div class="pn-kpis">' +
      '<div class="pn-kpi"><small>' + ic("calendario") + "Citas del día</small><b>" + lista.length + "</b><span>" + atendidas + " atendidas · " + pendientes + " por atender</span></div>" +
      '<div class="pn-kpi pn-kpi--acento"><small>' + ic("globo") + "Reservadas en línea</small><b>" + enLinea.length + "</b><span>" + wa + " por WhatsApp · " + (enLinea.length - wa) + " por la página</span></div>" +
      '<div class="pn-kpi"><small>' + ic("billete") + "Ingresos estimados</small><b>" + K.precio(plata) + "</b><span>Según los servicios agendados</span></div>" +
      '<div class="pn-kpi"><small>' + ic("grafico") + "Ocupación</small><b>" + pct + " %</b><span>De las horas de trabajo</span></div>" +
      '<div class="pn-kpi"><small>' + ic("reloj") + etqProx + "</small><b>" + (prox ? hm(prox.ini) + " · " + esc(prox.cliente) : "—") + "</b><span>" +
      (prox ? esc(prox.servicio.nombre) + " con " + esc(K.primerNombre(prox.b)) : f < hoy ? "Día terminado" : "Sin citas pendientes") + "</span></div>" +
      "</div>";
  }

  function grilla(dia, f, h) {
    var filas = (h.fin - h.ini) / INT, ya = K.ahora(), hoy = ya.fecha, alto = filas * FILA;
    var verAhora = f === hoy && ya.min >= h.ini && ya.min < h.fin, yAhora = (ya.min - h.ini) / INT * FILA;
    var horas = "";
    for (var i = 0; i < filas; i++) horas += '<div class="pn-g-hora' + (i % 2 ? " media" : "") + '">' + hm(h.ini + i * INT) + "</div>";
    if (verAhora) horas += '<div class="pn-ahora-hora" style="top:' + yAhora + 'px">' + hm(ya.min) + "</div>";
    var cab = '<div class="pn-g-esq"></div>' + dia.map(function (d) {
      var n = d.citas.filter(function (c) { return (c.tipo === "sim" || c.tipo === "reserva") && c.estado !== "cancelada"; }).length;
      return '<div class="pn-g-barbero"><img src="' + esc(K.img(d.barbero.img)) + '" alt="" width="36" height="36"><div><b>' + esc(d.barbero.nombre) + "</b><span>" +
        (d.abierto ? n + (n === 1 ? " cita" : " citas") + " · " + esc(d.barbero.cargo) : "No trabaja este día") + "</span></div></div>";
    }).join("");
    var cols = dia.map(function (d, idx) {
      if (!d.abierto) return '<div class="pn-g-col libre-dia" style="height:' + alto + 'px"><div class="pn-g-nota">' + esc(K.primerNombre(d.barbero)) + " descansa este día</div></div>";
      var tapado = [], bloques = "";
      d.citas.forEach(function (c) {
        if ((c.tipo === "sim" || c.tipo === "reserva") && c.estado === "cancelada") return;
        var i0 = (c.ini - h.ini) / INT;
        for (var k = 0; k < c.bloques; k++) tapado[i0 + k] = true;
        bloques += bloque(c, d.barbero, h);
      });
      var huecos = "";
      for (var i = 0; i < filas; i++) {
        var m = h.ini + i * INT, pasado = f < hoy || (f === hoy && m + INT <= ya.min);
        if (tapado[i]) { huecos += '<div class="pn-hueco" aria-hidden="true"></div>'; continue; }
        var off = !PUEDE || pasado;
        huecos += '<button class="pn-hueco" type="button" data-hueco="' + d.barbero.id + "|" + hm(m) + '"' + (off ? " disabled" : "") +
          ' aria-label="' + (off ? "Libre" : "Agendar o bloquear") + " · " + esc(K.primerNombre(d.barbero)) + " · " + hm(m) + '">' + (off ? "" : ic("plus") + "Libre · " + hm(m)) + "</button>";
      }
      var linea = verAhora ? '<div class="pn-ahora' + (idx === 0 ? " primera" : "") + '" style="top:' + yAhora + 'px"></div>' : "";
      return '<div class="pn-g-col" data-col="' + d.barbero.id + '" style="height:' + alto + 'px">' + huecos + bloques + linea + "</div>";
    }).join("");
    return '<div class="pn-agenda"><div class="pn-g-scroll" data-scroll><div class="pn-g" style="--cols:' + dia.length + '">' + cab +
      '<div class="pn-g-horas" style="height:' + alto + 'px">' + horas + "</div>" + cols + "</div></div></div>";
  }

  function bloque(c, b, h) {
    var top = (c.ini - h.ini) / INT * FILA + 2, alto = c.bloques * FILA - 4, pos = ' style="top:' + top + "px;height:" + alto + 'px"';
    if (c.tipo === "almuerzo") return '<div class="pn-raya"' + pos + ">" + ic("reloj") + "Almuerzo</div>";
    if (c.tipo === "bloqueo") {
      return '<button class="pn-raya bloqueo" type="button" data-cita="' + esc(c.clave) + '"' + pos + ">" + ic("candado") + "Bloqueado" +
        (c.bloqueo && c.bloqueo.motivo ? " · " + esc(c.bloqueo.motivo) : "") + "</button>";
    }
    var real = c.tipo === "reserva", nueva = real && esNueva(c.reserva), corta = c.bloques <= 1;
    var clases = "pn-cita est-" + c.estado + (real ? " real" : "") + (nueva ? " nueva" : "") + (corta ? " corta" : "");
    var marcas = '<span class="pn-marcas">' + (nueva ? '<span class="pn-chip nueva">Nueva</span>' : "") + chipOrigen(c.origen, true) + "</span>";
    var etq = hm(c.ini) + ", " + c.cliente + ", " + c.servicio.nombre + ", " + (ESTADO[c.estado] || "") + (nueva ? ", nueva" : "");
    if (corta) {
      return '<button class="' + clases + '" type="button" data-cita="' + esc(c.clave) + '"' + pos + ' aria-label="' + esc(etq) + '">' +
        '<span class="pn-cita-l1"><b>' + hm(c.ini) + "</b></span>" + '<span class="pn-cita-cli">' + esc(c.cliente) + "</span>" + marcas + "</button>";
    }
    return '<button class="' + clases + '" type="button" data-cita="' + esc(c.clave) + '"' + pos + ' aria-label="' + esc(etq) + '">' +
      '<span class="pn-cita-l1"><b>' + hm(c.ini) + "</b>· " + c.servicio.min + " min" + marcas + "</span>" +
      '<span class="pn-cita-cli">' + esc(c.cliente) + "</span>" +
      '<span class="pn-cita-srv">' + esc(c.servicio.nombre) + " · " + K.precio(c.servicio.precio) + (c.estado !== "confirmada" ? " · " + ESTADO[c.estado] : "") + "</span></button>";
  }

  function lista(dia, f, h) {
    var filtros = '<div class="pn-filtros" role="group" aria-label="Barbero">' +
      '<button type="button" data-filtro="todos" aria-pressed="' + (S.filtro === "todos") + '">Todos</button>' +
      dia.map(function (d) {
        return '<button type="button" data-filtro="' + d.barbero.id + '" aria-pressed="' + (S.filtro === d.barbero.id) + '"><img src="' + esc(K.img(d.barbero.img)) + '" alt="">' +
          esc(K.primerNombre(d.barbero)) + "</button>";
      }).join("") + "</div>";
    var items = [];
    dia.forEach(function (d) {
      if (S.filtro !== "todos" && S.filtro !== d.barbero.id) return;
      d.citas.forEach(function (c) {
        if ((c.tipo === "sim" || c.tipo === "reserva") && c.estado === "cancelada") return;
        if (c.tipo === "almuerzo" && S.filtro === "todos") return;
        items.push({ c: c, b: d.barbero });
      });
    });
    items.sort(function (a, b) { return a.c.ini - b.c.ini; });
    if (!items.length) return filtros + '<div class="pn-vacio">' + ic("calendario") + "<p>No hay citas este día.</p></div>";
    return filtros + '<div class="pn-lista">' + items.map(function (x) {
      var c = x.c, b = x.b;
      if (c.tipo === "almuerzo" || c.tipo === "bloqueo") {
        var t = c.tipo === "almuerzo" ? "Almuerzo" : "Bloqueado" + (c.bloqueo && c.bloqueo.motivo ? " · " + c.bloqueo.motivo : "");
        return '<' + (c.tipo === "bloqueo" ? 'button type="button" data-cita="' + esc(c.clave) + '"' : "div") + ' class="pn-li raya"><span class="pn-li-hora"><b>' + hm(c.ini) + "</b><span>" + hm(c.fin) + "</span></span>" +
          '<span class="pn-li-txt"><b>' + esc(t) + "</b><span>" + esc(b.nombre) + "</span></span><span></span></" + (c.tipo === "bloqueo" ? "button" : "div") + ">";
      }
      var real = c.tipo === "reserva", nueva = real && esNueva(c.reserva);
      return '<button type="button" class="pn-li est-' + c.estado + (real ? " real" : "") + '" data-cita="' + esc(c.clave) + '">' +
        '<span class="pn-li-hora"><b>' + hm(c.ini) + "</b><span>" + c.servicio.min + " min</span></span>" +
        '<span class="pn-li-txt"><b>' + esc(c.cliente) + "</b><span>" + esc(c.servicio.nombre) + " · " + esc(K.primerNombre(b)) + "</span></span>" +
        '<span class="pn-li-der">' + (nueva ? '<span class="pn-chip nueva">Nueva</span>' : chipOrigen(c.origen, true)) + chipEstado(c.estado) + "</span></button>";
    }).join("") + "</div>";
  }

  /* ── Vista: reservas en línea ── */
  function enLinea() {
    return K.datos().reservas.filter(function (r) { return r.origen === "web" || r.origen === "whatsapp"; })
      .sort(function (a, b) { return String(b.creada || "").localeCompare(String(a.creada || "")); });
  }
  function vistaReservas() {
    var l = enLinea();
    var acc = PUEDE ? (S.reiniciar
      ? '<span class="pn-confirmar">¿Borrar todas las reservas de prueba?<button class="pn-btn pn-btn--rojo" type="button" data-reiniciar-si>Sí, reiniciar</button><button class="pn-btn" type="button" data-reiniciar-no>No</button></span>'
      : '<button class="pn-btn pn-btn--peligro" type="button" data-reiniciar>' + ic("refrescar") + "Reiniciar demostración</button>") : "";
    var cab = '<div class="pn-res-cab"><div><h1 class="t-cond">Reservas en línea</h1><p>Las que sus clientes hicieron solos, desde la página o por WhatsApp.</p></div>' +
      '<div class="pn-cab-der">' + acc + "</div></div>";
    if (!l.length) {
      return cab + '<div class="pn-vacio">' + ic("campana") + "<p><b>Todavía no llegan reservas en línea.</b><br>Haga una de prueba desde la página" +
        (N.whatsapp ? " o escriba <b>barberia</b> al WhatsApp " + esc(K.telBonito(N.whatsapp)) : "") + ".</p>" +
        '<a class="pn-btn pn-btn--negro" href="../#reservar" target="_blank" rel="noopener">' + ic("abrir") + "Abrir la página</a></div>";
    }
    var filas = l.map(function (r) {
      var s = K.servicio(r.servicio), b = K.barbero(r.barbero), nueva = esNueva(r);
      return '<tr class="' + (nueva ? "nueva" : "") + '"><td><b>' + esc(hace(r.creada)) + "</b><small>" + esc(r.codigo || "") + "</small></td>" +
        "<td><b>" + esc(r.nombre) + "</b><small>" + esc(r.oculto ? r.telefono || "" : K.telBonito(r.telefono)) + "</small></td>" +
        "<td><b>" + esc(s ? s.nombre : r.servicio) + "</b><small>" + (s ? K.precio(s.precio) + " · " + s.min + " min" : "") + "</small></td>" +
        "<td><b>" + esc(K.fRel(r.fecha)) + " · " + esc(r.hora) + "</b><small>" + esc(K.cap(K.fLargo(r.fecha))) + "</small></td>" +
        "<td><b>" + esc(b ? b.nombre : "") + "</b><small>" + (r.cualquiera ? "Asignado (cualquier profesional)" : "Elegido por el cliente") + "</small></td>" +
        "<td>" + chipOrigen(r.origen) + "</td><td>" + (nueva ? '<span class="pn-chip nueva">Nueva</span> ' : "") + chipEstado(r.estado || "confirmada") + "</td>" +
        '<td><button class="pn-btn" type="button" data-ver="' + esc(r.codigo) + '" data-ver-fecha="' + esc(r.fecha) + '">Ver</button></td></tr>';
    }).join("");
    var tarjetas = l.map(function (r) {
      var s = K.servicio(r.servicio), b = K.barbero(r.barbero), nueva = esNueva(r);
      return '<button type="button" class="pn-li' + (nueva ? " real" : "") + '" data-ver="' + esc(r.codigo) + '" data-ver-fecha="' + esc(r.fecha) + '">' +
        '<span class="pn-li-hora"><b>' + esc(r.hora) + "</b><span>" + esc(K.fRel(r.fecha)) + "</span></span>" +
        '<span class="pn-li-txt"><b>' + esc(r.nombre) + "</b><span>" + esc(s ? s.nombre : "") + " · " + esc(K.primerNombre(b)) + " · " + esc(hace(r.creada)) + "</span></span>" +
        '<span class="pn-li-der">' + chipOrigen(r.origen, true) + chipEstado(r.estado || "confirmada") + "</span></button>";
    }).join("");
    return cab + '<div class="pn-tabla-caja"><table class="pn-tabla"><thead><tr><th>Recibida</th><th>Cliente</th><th>Servicio</th><th>Cita</th><th>Barbero</th><th>Origen</th><th>Estado</th><th></th></tr></thead><tbody>' +
      filas + '</tbody></table></div><div class="pn-tarjetas">' + tarjetas + "</div>";
  }

  /* ── Pintar ── */
  function pintar() {
    var sc = $("[data-scroll]", app), arriba = sc ? sc.scrollTop : null, lado = sc ? sc.scrollLeft : 0, y = window.scrollY;
    app.innerHTML = S.vista === "agenda" ? vistaAgenda() : vistaReservas();
    var sc2 = $("[data-scroll]", app);
    if (sc2) {
      if (arriba !== null && S.desplazado[S.fecha]) { sc2.scrollTop = arriba; sc2.scrollLeft = lado; }
      else {
        S.desplazado[S.fecha] = true;
        var linea = $(".pn-ahora", app), h = K.horario(S.fecha);
        var objetivo = linea ? parseFloat(linea.style.top) - 90 : 0;
        if (!linea && h) { var pri = activas(diaDe(S.fecha))[0]; if (pri) objetivo = (pri.ini - h.ini) / INT * FILA - 30; }
        sc2.scrollTop = Math.max(0, objetivo);
      }
    }
    if (Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y);
    $$("[data-tab]").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.tab === S.vista ? "true" : "false"); });
    var cuenta = $("[data-cuenta]"), hoy = K.ahora().fecha;
    var n = enLinea().filter(function (r) { return (r.estado === "confirmada" || r.estado === "llego") && r.fecha >= hoy; }).length;
    if (cuenta) { cuenta.textContent = n; cuenta.hidden = !n; }
    if (S.cajon) pintarCajon();
  }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ── Cajón: detalle de cita, bloqueo o formulario ── */
  var cajon = $("#pn-cajon"), velo = $("[data-velo]");
  function abrirCajon(que) {
    S.cajon = que; S.confirmar = null;
    pintarCajon();
    if (cajon) { cajon.classList.add("abierto"); cajon.setAttribute("aria-hidden", "false"); }
    if (velo) velo.hidden = false;
    setTimeout(function () { var x = cajon && cajon.querySelector("input, [data-cerrar-cajon]"); if (x) try { x.focus({ preventScroll: true }); } catch (err) { x.focus(); } }, 60);
  }
  function cerrarCajon() {
    S.cajon = null; S.form = null; S.confirmar = null;
    if (cajon) { cajon.classList.remove("abierto"); cajon.setAttribute("aria-hidden", "true"); }
    if (velo) velo.hidden = true;
  }
  function cabCajon(pre, titulo) {
    return '<div class="pn-cajon-cab"><div><small>' + esc(pre) + '</small><h2 class="t-cond">' + esc(titulo) + "</h2></div>" +
      '<button class="pn-btn pn-icono" type="button" data-cerrar-cajon aria-label="Cerrar">' + ic("x") + "</button></div>";
  }
  function pintarCajon() {
    if (!cajon || !S.cajon) return;
    if (S.cajon.tipo === "form") { cajon.innerHTML = cajonForm(); return; }
    var x = buscar(S.cajon.clave, S.cajon.fecha);
    if (!x) { cajon.innerHTML = cabCajon("Agenda", "Ya no está") + '<div class="pn-cajon-cuerpo"><p class="pn-nota">' + ic("info") + "Esta cita cambió o se borró. Cierre y mire la agenda.</p></div>"; return; }
    cajon.innerHTML = x.c.tipo === "bloqueo" ? cajonBloqueo(x) : cajonCita(x);
  }

  function cajonCita(x) {
    var c = x.c, b = x.b, f = x.f, r = c.reserva, s = c.servicio, oculto = r && r.oculto, cancelada = c.estado === "cancelada";
    var filas = [["Servicio", s.nombre + " · " + K.precio(s.precio)], ["Fecha", K.fCompleta(f)], ["Hora", hm(c.ini) + " – " + hm(c.fin) + " (" + s.min + " min)"],
      ["Barbero", b.nombre + (r && r.cualquiera ? " (asignado)" : "")]];
    if (r) { filas.push(["Código", r.codigo]); filas.push(["Recibida", hace(r.creada) + " · " + origen(c.origen).txt]); }
    var wa = "";
    if (c.telefono && !oculto) {
      var texto = "Hola " + String(c.cliente).split(" ")[0] + ", te escribimos de " + N.nombre + " para recordarte tu cita del " + K.fLargo(f) + " a las " + hm(c.ini) +
        " con " + K.primerNombre(b) + ". Te esperamos.";
      wa = '<div class="pn-wa"><div><small>WhatsApp del cliente</small><b>' + esc(K.telBonito(c.telefono)) + "</b></div>" +
        '<a class="pn-btn pn-btn--negro" href="https://wa.me/' + telWa(c.telefono) + "?text=" + encodeURIComponent(texto) + '" target="_blank" rel="noopener">' + ic("chat") + "Recordarle</a></div>" +
        '<p class="pn-nota">' + ic("info") + "Se abre WhatsApp con el recordatorio escrito; usted decide si lo envía.</p>";
    } else if (c.telefono && oculto) {
      wa = '<div class="pn-wa"><div><small>WhatsApp del cliente</small><b>' + esc(c.telefono) + '</b></div></div><p class="pn-nota">' + ic("candado") + "Para ver el número completo, abra el panel con su clave.</p>";
    }
    var botones = [["confirmada", "calendario", "Confirmada"], ["llego", "entrar", "Llegó"], ["atendida", "check", "Atendido"], ["novino", "ban", "No vino"]];
    var seg = '<div><p class="pn-seccion-t">Estado</p><div class="pn-segmento" role="group" aria-label="Estado de la cita">' + botones.map(function (o) {
      return '<button type="button" class="e-' + o[0] + '" data-estado="' + o[0] + '" aria-pressed="' + (c.estado === o[0]) + '"' + (PUEDE && !cancelada ? "" : " disabled") + ">" + ic(o[1]) + o[2] + "</button>";
    }).join("") + "</div></div>";
    var cancelar = "";
    if (PUEDE && !cancelada) {
      cancelar = S.confirmar === "cancelar"
        ? '<div class="pn-confirmar">¿Cancelar la cita de ' + esc(String(c.cliente).split(" ")[0]) + '? El horario queda libre.<button class="pn-btn pn-btn--rojo" type="button" data-cancelar-si>Sí, cancelar</button><button class="pn-btn" type="button" data-cancelar-no>No</button></div>'
        : '<button class="pn-btn pn-btn--peligro pn-btn--ancho" type="button" data-cancelar>' + ic("x") + "Cancelar cita</button>";
    }
    return cabCajon("Cita · " + b.nombre, c.cliente) +
      '<div class="pn-cajon-cuerpo">' +
      '<div class="pn-chips">' + (r && esNueva(r) ? '<span class="pn-chip nueva">Nueva</span>' : "") + chipOrigen(c.origen) + chipEstado(c.estado) + "</div>" +
      '<dl class="pn-dl">' + filas.map(function (p) { return "<div><dt>" + p[0] + "</dt><dd>" + esc(p[1]) + "</dd></div>"; }).join("") + "</dl>" +
      wa + (cancelada ? '<p class="pn-nota">' + ic("info") + "Esta cita está cancelada; el horario quedó libre.</p>" : seg) +
      '<p class="pn-error" data-error hidden></p>' + cancelar + "</div>";
  }

  function cajonBloqueo(x) {
    var c = x.c, bl = c.bloqueo || {};
    return cabCajon("Horario bloqueado · " + x.b.nombre, hm(c.ini) + " – " + hm(c.fin)) +
      '<div class="pn-cajon-cuerpo"><dl class="pn-dl">' +
      "<div><dt>Barbero</dt><dd>" + esc(x.b.nombre) + "</dd></div>" +
      "<div><dt>Fecha</dt><dd>" + esc(K.fCompleta(x.f)) + "</dd></div>" +
      "<div><dt>Motivo</dt><dd>" + esc(bl.motivo || "Sin motivo") + "</dd></div></dl>" +
      '<p class="pn-nota">' + ic("info") + "Mientras esté bloqueado, nadie puede reservar esas horas en la página ni por WhatsApp.</p>" +
      '<p class="pn-error" data-error hidden></p>' +
      (PUEDE ? '<button class="pn-btn pn-btn--negro pn-btn--ancho pn-btn--grande" type="button" data-desbloquear="' + esc(c.clave) + '">' + ic("candado") + "Quitar bloqueo</button>" : "") +
      "</div>";
  }

  /* formulario: agendar cita o bloquear horario */
  function abrirForm(barberoId, hora) {
    var dia = diaDe(S.fecha), trabajan = dia.filter(function (d) { return d.abierto; });
    if (!trabajan.length) return;
    var b = barberoId && trabajan.some(function (d) { return d.barbero.id === barberoId; }) ? barberoId : trabajan[0].barbero.id;
    S.form = { tipo: "cita", barbero: b, hora: hora || "", servicio: N.servicios[0].id, nombre: "", telefono: "", n: 1, motivo: "" };
    abrirCajon({ tipo: "form" });
  }
  function horasLibres(bId, dur) {
    var b = K.barbero(bId);
    return b ? K.iniciosBarbero(b, S.fecha, dur, { sinAnticipacion: true }).filter(function (m) {
      var ya = K.ahora(); return S.fecha > ya.fecha || m + INT > ya.min;
    }) : [];
  }
  function tramoLibre(bId, hora) {
    var b = K.barbero(bId), oc = K.ocupacion(b, S.fecha), h = K.horario(S.fecha);
    if (!oc || !h) return 0;
    var i = (K.aMin(hora) - h.ini) / INT, n = 0;
    while (i + n < oc.length && !oc[i + n]) n++;
    return n;
  }
  function cajonForm() {
    var F = S.form, dia = diaDe(S.fecha), trabajan = dia.filter(function (d) { return d.abierto; });
    var opBarbero = trabajan.map(function (d) { return '<option value="' + d.barbero.id + '"' + (F.barbero === d.barbero.id ? " selected" : "") + ">" + esc(d.barbero.nombre) + "</option>"; }).join("");
    var s = K.servicio(F.servicio), dur = F.tipo === "cita" ? s.min : INT;
    var libres = horasLibres(F.barbero, dur).map(hm);
    if (libres.indexOf(F.hora) < 0) F.hora = libres[0] || "";
    var opHora = libres.length ? libres.map(function (x) { return '<option value="' + x + '"' + (F.hora === x ? " selected" : "") + ">" + x + "</option>"; }).join("")
      : '<option value="">Sin horas libres este día</option>';
    var cuerpo = '<div class="pn-tipo" role="group" aria-label="Qué quiere hacer">' +
      '<button type="button" data-tipo="cita" aria-pressed="' + (F.tipo === "cita") + '">Agendar cita</button>' +
      '<button type="button" data-tipo="bloqueo" aria-pressed="' + (F.tipo === "bloqueo") + '">Bloquear horario</button></div>';
    if (F.tipo === "cita") {
      cuerpo += '<div class="pn-campo"><label for="pf-nombre">Cliente</label><input id="pf-nombre" data-f="nombre" autocomplete="off" maxlength="60" placeholder="Nombre del cliente" value="' + esc(F.nombre) + '"></div>' +
        '<div class="pn-campo"><label for="pf-tel">WhatsApp (opcional)</label><input id="pf-tel" data-f="telefono" type="tel" inputmode="tel" maxlength="20" placeholder="099 123 4567" value="' + esc(F.telefono) + '"><p class="ayuda">Para enviarle el recordatorio con un toque.</p></div>' +
        '<div class="pn-campo"><label for="pf-srv">Servicio</label><select id="pf-srv" data-f="servicio">' + N.servicios.map(function (x) {
          return '<option value="' + x.id + '"' + (F.servicio === x.id ? " selected" : "") + ">" + esc(x.nombre) + " · " + x.min + " min · " + K.precio(x.precio) + "</option>";
        }).join("") + "</select></div>" +
        '<div class="pn-fila2"><div class="pn-campo"><label for="pf-b">Barbero</label><select id="pf-b" data-f="barbero">' + opBarbero + "</select></div>" +
        '<div class="pn-campo"><label for="pf-h">Hora</label><select id="pf-h" data-f="hora"' + (libres.length ? "" : " disabled") + ">" + opHora + "</select></div></div>";
    } else {
      var tramo = F.hora ? tramoLibre(F.barbero, F.hora) : 0;
      var opDur = [[1, "30 minutos"], [2, "1 hora"], [4, "2 horas"], [99, "Hasta el cierre o la próxima cita"]].filter(function (o) { return o[0] === 99 || o[0] <= tramo; })
        .map(function (o) { return '<option value="' + o[0] + '"' + (F.n === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("");
      cuerpo += '<div class="pn-fila2"><div class="pn-campo"><label for="pf-b">Barbero</label><select id="pf-b" data-f="barbero">' + opBarbero + "</select></div>" +
        '<div class="pn-campo"><label for="pf-h">Desde</label><select id="pf-h" data-f="hora"' + (libres.length ? "" : " disabled") + ">" + opHora + "</select></div></div>" +
        '<div class="pn-campo"><label for="pf-n">Durante</label><select id="pf-n" data-f="n">' + opDur + "</select></div>" +
        '<div class="pn-campo"><label for="pf-m">Motivo (opcional)</label><input id="pf-m" data-f="motivo" maxlength="40" placeholder="Ej.: permiso, capacitación" value="' + esc(F.motivo) + '"></div>' +
        '<p class="pn-nota">' + ic("info") + "Las horas bloqueadas dejan de aparecer en la página y en WhatsApp.</p>";
    }
    return cabCajon(K.fCompleta(S.fecha), F.tipo === "cita" ? "Nueva cita" : "Bloquear horario") +
      '<form class="pn-cajon-cuerpo pn-form" data-form novalidate>' + cuerpo + '<p class="pn-error" data-error hidden></p></form>' +
      '<div class="pn-cajon-pie"><button class="pn-btn pn-btn--negro pn-btn--grande pn-btn--ancho" type="button" data-guardar' + (F.hora ? "" : " disabled") + ">" +
      (F.tipo === "cita" ? ic("check") + "Guardar cita" : ic("candado") + "Bloquear horario") + "</button>" +
      '<button class="pn-btn pn-btn--ancho" type="button" data-cerrar-cajon>Cancelar</button></div>';
  }
  function errorCajon(t) { var e = cajon && cajon.querySelector("[data-error]"); if (e) { e.textContent = t; e.hidden = !t; } }

  function guardarForm(boton) {
    var F = S.form;
    if (!F || !F.hora) return;
    if (F.tipo === "cita") {
      if (!K.nombreOk(F.nombre)) { errorCajon("Escriba el nombre del cliente."); var i = $("#pf-nombre"); if (i) i.focus(); return; }
      if (F.telefono && !K.telNormal(F.telefono)) { errorCajon("El WhatsApp no parece de Ecuador. Ejemplo: 099 123 4567, o déjelo vacío."); return; }
    }
    boton.classList.add("cargando");
    var p = F.tipo === "cita"
      ? C.agendar({ servicio: F.servicio, barbero: F.barbero, fecha: S.fecha, hora: F.hora, nombre: F.nombre, telefono: F.telefono })
      : C.bloquear({ barbero: F.barbero, fecha: S.fecha, hora: F.hora, n: Math.max(1, Math.min(F.n, tramoLibre(F.barbero, F.hora) || 1)), motivo: F.motivo.trim() });
    p.then(function (j) {
      boton.classList.remove("cargando");
      if (!j || !j.ok) { errorCajon((j && j.mensaje) || "No se pudo guardar. Intente de nuevo."); return; }
      var txt = F.tipo === "cita" ? "Cita guardada: " + F.nombre.trim() + " · " + F.hora : "Horario bloqueado desde las " + F.hora;
      cerrarCajon(); pintar(); avisoSimple(txt);
    });
  }

  /* ── Avisos ── */
  var avisos = $("#pn-avisos");
  function avisoSimple(t) {
    if (!avisos) return;
    var d = document.createElement("div");
    d.className = "pn-aviso";
    d.innerHTML = '<div class="pn-aviso-ic">' + ic("check") + "</div><div><b>" + esc(t) + '</b></div><div class="pn-aviso-acc"><button class="x" type="button" aria-label="Cerrar">' + ic("x") + "</button></div>";
    avisos.appendChild(d);
    setTimeout(function () { d.remove(); }, 5000);
  }
  function avisoNueva(r) {
    var s = K.servicio(r.servicio), b = K.barbero(r.barbero), o = origen(r.origen);
    var txt = r.nombre + " · " + (s ? s.nombre : "") + " · " + K.fRel(r.fecha) + " " + r.hora + " · " + K.primerNombre(b);
    if (avisos) {
      var d = document.createElement("div");
      d.className = "pn-aviso"; d.setAttribute("role", "status");
      d.innerHTML = '<div class="pn-aviso-ic">' + ic("campana") + "</div><div><b>Nueva reserva por " + o.txt + "</b><span>" + esc(txt) + "</span></div>" +
        '<div class="pn-aviso-acc"><button type="button" data-ver="' + esc(r.codigo) + '" data-ver-fecha="' + esc(r.fecha) + '">Ver</button>' +
        '<button class="x" type="button" aria-label="Cerrar">' + ic("x") + "</button></div>";
      avisos.appendChild(d);
      setTimeout(function () { d.remove(); }, 15000);
      while (avisos.children.length > 3) avisos.removeChild(avisos.firstChild);
    }
    S.sinVer++;
    document.title = "(" + S.sinVer + ") " + TITULO;
    if (EMBEBIDO) { try { window.parent.postMessage({ tipo: "bk-nueva", texto: "Nueva reserva por " + o.txt + ": " + txt }, location.origin); } catch (err) { /* nada */ } }
    else sonar();
  }
  var actx = null;
  function sonar() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      [[880, 0], [1320, 0.16]].forEach(function (n) {
        var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + n[1];
        o.type = "sine"; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + 0.45);
      });
    } catch (err) { /* sin sonido */ }
  }
  function leido() { if (S.sinVer) { S.sinVer = 0; document.title = TITULO; } }
  document.addEventListener("pointerdown", function () {
    leido();
    if (!EMBEBIDO) try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (err) { /* nada */ }
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) setTimeout(leido, 4000); });

  /* ── Eventos ── */
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("button, a");
    if (!t) { if (ev.target.closest("[data-velo]")) cerrarCajon(); return; }
    var ds = t.dataset;
    if (t.classList.contains("x") && t.closest(".pn-aviso")) { t.closest(".pn-aviso").remove(); return; }
    if (ds.tab) { S.vista = ds.tab; S.reiniciar = false; cerrarCajon(); pintar(); window.scrollTo(0, 0); return; }
    if (ds.dia) { S.fecha = ds.dia === "hoy" ? K.ahora().fecha : K.sumar(S.fecha, +ds.dia); cerrarCajon(); pintar(); return; }
    if (ds.irFecha) { S.fecha = ds.irFecha; pintar(); return; }
    if (ds.filtro) { S.filtro = ds.filtro; pintar(); return; }
    if (t.hasAttribute("data-nueva")) { if (PUEDE) abrirForm(null, null); return; }
    if (ds.hueco) { var p = ds.hueco.split("|"); abrirForm(p[0], p[1]); return; }
    if (ds.cita) { abrirCajon({ tipo: "cita", clave: ds.cita, fecha: S.fecha }); return; }
    if (ds.ver) {
      var av = t.closest(".pn-aviso"); if (av) av.remove();
      leido();
      S.vista = "agenda"; S.fecha = ds.verFecha || S.fecha; S.desplazado[S.fecha] = false; pintar();
      var cod = ds.ver;
      setTimeout(function () {
        var bloque = app.querySelector('[data-cita="' + (window.CSS && CSS.escape ? CSS.escape(cod) : cod) + '"]');
        if (bloque) bloque.scrollIntoView({ block: "center" });
      }, 30);
      abrirCajon({ tipo: "cita", clave: cod, fecha: S.fecha });
      return;
    }
    if (t.hasAttribute("data-cerrar-cajon")) { cerrarCajon(); return; }
    if (ds.tipo && S.form) { S.form.tipo = ds.tipo; S.form.n = 1; pintarCajon(); return; }
    if (t.hasAttribute("data-guardar")) { guardarForm(t); return; }
    if (ds.estado && S.cajon) {
      t.classList.add("cargando");
      C.estado(S.cajon.clave, ds.estado).then(function (j) { if (!j.ok) errorCajon(j.mensaje || "No se pudo cambiar el estado."); pintar(); });
      return;
    }
    if (t.hasAttribute("data-cancelar")) { S.confirmar = "cancelar"; pintarCajon(); return; }
    if (t.hasAttribute("data-cancelar-no")) { S.confirmar = null; pintarCajon(); return; }
    if (t.hasAttribute("data-cancelar-si") && S.cajon) {
      t.classList.add("cargando");
      C.estado(S.cajon.clave, "cancelada").then(function (j) {
        if (!j.ok) { errorCajon(j.mensaje || "No se pudo cancelar."); return; }
        cerrarCajon(); pintar(); avisoSimple("Cita cancelada. El horario quedó libre.");
      });
      return;
    }
    if (ds.desbloquear) {
      t.classList.add("cargando");
      C.desbloquear(ds.desbloquear).then(function (j) { if (!j.ok) { errorCajon(j.mensaje || "No se pudo quitar."); return; } cerrarCajon(); pintar(); avisoSimple("Bloqueo quitado. Esas horas vuelven a estar libres."); });
      return;
    }
    if (t.hasAttribute("data-reiniciar")) { S.reiniciar = true; pintar(); return; }
    if (t.hasAttribute("data-reiniciar-no")) { S.reiniciar = false; pintar(); return; }
    if (t.hasAttribute("data-reiniciar-si")) { reiniciar(t); return; }
  });
  function reiniciar(boton) {
    if (boton) boton.classList.add("cargando");
    return C.reiniciar().then(function (j) {
      S.reiniciar = false;
      if (j && j.ok) { S.vistos = new Set(); avisoSimple("Demostración reiniciada: sin reservas de prueba."); }
      pintar();
      return j;
    });
  }
  document.addEventListener("input", function (ev) {
    var k = ev.target.dataset && ev.target.dataset.f;
    if (!k || !S.form) return;
    S.form[k] = ev.target.value;
    errorCajon("");
  });
  document.addEventListener("change", function (ev) {
    var k = ev.target.dataset && ev.target.dataset.f;
    if (!k || !S.form) return;
    S.form[k] = k === "n" ? +ev.target.value : ev.target.value;
    if (k === "servicio" || k === "barbero" || k === "hora") pintarCajon();
  });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && S.cajon) cerrarCajon(); });
  if (celular.addEventListener) celular.addEventListener("change", pintar);

  /* la vista de presentación (página madre) puede pedir reiniciar */
  window.addEventListener("message", function (ev) {
    if (ev.origin !== location.origin || !ev.data || ev.data.tipo !== "bk-reiniciar") return;
    if (!PUEDE) { ev.source.postMessage({ tipo: "bk-reiniciado", ok: false, mensaje: "El panel no tiene la clave." }, ev.origin); return; }
    reiniciar().then(function (j) { try { ev.source.postMessage({ tipo: "bk-reiniciado", ok: !!(j && j.ok) }, ev.origin); } catch (err) { /* nada */ } });
  });

  /* ── Conexión y tiempo real ── */
  var chipCx = $("[data-conexion]");
  function pintarConexion() {
    if (!chipCx) return;
    var m = C.modo();
    chipCx.className = "pn-conexion " + (m === "servidor" ? "ok" : "local");
    var s = chipCx.querySelector("span");
    if (s) s.textContent = m === "servidor" ? "En línea" : "Sin conexión · guardando en este equipo";
    chipCx.title = m === "servidor" ? "Conectado al servidor de reservas" : "No hay conexión con el servidor: lo que haga se guarda en este equipo";
  }
  C.alCambiar(function (d) {
    var codigos = d.reservas.map(function (r) { return r.codigo; });
    if (S.vistos === null) S.vistos = new Set(codigos);
    else d.reservas.forEach(function (r) {
      if (S.vistos.has(r.codigo)) return;
      S.vistos.add(r.codigo);
      if (r.origen !== "local" && r.estado !== "cancelada") avisoNueva(r);
    });
    pintarConexion();
    pintar();
  });
  var solo = $("[data-solo-lectura]");
  if (solo) solo.hidden = PUEDE;
  C.cargar().then(function () { pintarConexion(); pintar(); });
  C.vigilar(10000); // cada 10 s: la red de la casa corta el servidor si se consulta muy seguido
  setInterval(function () { pintarConexion(); if (!S.cajon || S.cajon.tipo !== "form") pintar(); }, 60000);
  setInterval(pintarConexion, 3000);
})();
