/* DEWAN Bookings · conexión v1 (solo navegador)
   Habla con el servidor de reservas (n8n) y, si no responde, sigue funcionando con lo guardado en este navegador.
   La usan la página pública (bookings-v2.js) y el panel del negocio (panel-v1.js).

   var C = DewanConexion.crear(K, { clave: "..." })   // K = DewanNucleo.crear(N); la clave solo la usa el panel
   C.cargar()            → trae reservas/bloqueos/estados y se los pasa al núcleo (K.usarDatos)
   C.reservar(d)         → { ok, reserva } | { ok:false, error, mensaje }   (cliente desde la página)
   C.mias() / C.refrescarMias() / C.cancelar(codigo)   → las reservas hechas desde ESTE navegador
   C.estado(clave, e) · C.agendar(d) · C.bloquear(d) · C.desbloquear(id) · C.reiniciar()   (panel, con clave)
   C.alCambiar(fn)       → fn(datos, info) cada vez que cambian los datos (servidor, otra pestaña o este navegador)
   C.vigilar(ms)         → vuelve a preguntar al servidor cada ms mientras la pestaña está a la vista
   C.modo()              → "servidor" | "local" */
(function (raiz) {
  "use strict";

  function crear(K, opc) {
    opc = opc || {};
    var N = K.N, URL = N.api || "", CLAVE = opc.clave || "";
    var LS = "dewan-bookings:" + N.id + ":";
    var oyentes = [], modo = URL ? "servidor" : "local", firma = "", reloj = null;

    function leer(k, def) { try { var t = localStorage.getItem(LS + k); return t ? JSON.parse(t) : def; } catch (e) { return def; } }
    function guardar(k, v) { try { localStorage.setItem(LS + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
    function avisarPestanas() { guardar("aviso", Date.now()); }

    function local() { return leer("local", { reservas: [], bloqueos: [], estados: {} }); }
    function guardarLocal(d) { guardar("local", d); }

    function pedir(params, ms) {
      if (!URL) return Promise.reject(new Error("sin servidor"));
      var q = Object.keys(params).filter(function (k) { return params[k] != null && params[k] !== ""; }).map(function (k) {
        var v = params[k]; return encodeURIComponent(k) + "=" + encodeURIComponent(typeof v === "string" ? v : JSON.stringify(v));
      }).join("&");
      var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var t = setTimeout(function () { if (ctl) ctl.abort(); }, ms || 9000);
      return fetch(URL + "?" + q + "&_=" + Date.now(), { cache: "no-store", signal: ctl ? ctl.signal : undefined })
        .then(function (r) { clearTimeout(t); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (j) { if (!j || typeof j !== "object") throw new Error("respuesta vacía"); return j; })
        .catch(function (e) { clearTimeout(t); throw e; });
    }

    function aplicar(d, info) {
      var nueva = JSON.stringify([d.reservas, d.bloqueos, d.estados]);
      var cambio = nueva !== firma;
      firma = nueva;
      K.usarDatos(d);
      if (cambio || (info && info.forzar)) oyentes.forEach(function (fn) { try { fn(K.datos(), info || {}); } catch (e) { /* un oyente roto no frena a los demás */ } });
    }

    function cargar() {
      return pedir({ a: "listar", k: CLAVE }).then(function (j) {
        modo = "servidor";
        aplicar({ reservas: j.reservas || [], bloqueos: j.bloqueos || [], estados: j.estados || {} }, { origen: "servidor", clave: !!j.clave });
        return K.datos();
      }).catch(function () {
        modo = "local";
        aplicar(local(), { origen: "local" });
        return K.datos();
      });
    }

    /* reservas hechas desde este navegador (para «Mis reservas» y el WhatsApp de confirmación) */
    function mias() { return leer("mias", []); }
    function guardarMia(r) { var l = mias().filter(function (x) { return x.codigo !== r.codigo; }); l.push(r); guardar("mias", l.slice(-30)); }

    function reservar(d) {
      var arm = K.armarReserva(d, { telefonoObligatorio: true });
      if (!arm.ok) return Promise.resolve(arm);
      return pedir({ a: "reservar", d: { servicio: d.servicio, barbero: d.barbero, fecha: d.fecha, hora: d.hora, nombre: d.nombre, telefono: d.telefono } }, 12000)
        .then(function (j) {
          if (j.ok && j.reserva) { guardarMia(j.reserva); avisarPestanas(); return cargar().then(function () { return j; }); }
          if (j.error === "ocupado") return cargar().then(function () { return j; });
          return j;
        })
        .catch(function () {
          // sin servidor: queda guardada en este navegador (la demo sigue funcionando)
          var l = local(); l.reservas.push(arm.reserva); guardarLocal(l); guardarMia(arm.reserva);
          modo = "local"; aplicar(l, { origen: "local" }); avisarPestanas();
          return { ok: true, reserva: arm.reserva, sinServidor: true };
        });
    }

    function refrescarMias() {
      var l = mias();
      if (!l.length || modo !== "servidor") return Promise.resolve(l);
      return pedir({ a: "mias", d: l.map(function (r) { return { c: r.codigo, t: r.telefono }; }) }).then(function (j) {
        var est = {}; (j.reservas || []).forEach(function (x) { est[x.codigo] = x.estado; });
        l.forEach(function (r) { if (est[r.codigo]) r.estado = est[r.codigo]; });
        guardar("mias", l);
        return l;
      }).catch(function () { return l; });
    }

    function cancelar(codigo) {
      var r = mias().filter(function (x) { return x.codigo === codigo; })[0];
      if (!r) return Promise.resolve({ ok: false });
      var marcar = function () { var l = mias(); l.forEach(function (x) { if (x.codigo === codigo) { x.estado = "cancelada"; x.canceladaPor = "cliente"; } }); guardar("mias", l); };
      if (modo === "servidor") {
        return pedir({ a: "cancelar", c: codigo, t: r.telefono }).then(function (j) { if (j.ok) { marcar(); avisarPestanas(); } return cargar().then(function () { return j; }); })
          .catch(function () { return { ok: false, error: "red", mensaje: "No pudimos cancelar. Revisa tu internet." }; });
      }
      var l = local(); l.reservas.forEach(function (x) { if (x.codigo === codigo) { x.estado = "cancelada"; x.canceladaPor = "cliente"; } }); guardarLocal(l);
      marcar(); aplicar(l, { origen: "local" }); avisarPestanas();
      return Promise.resolve({ ok: true });
    }

    /* ── Panel (con la clave del negocio) ── */
    function accionPanel(params, enLocal) {
      if (modo === "servidor") {
        params.k = CLAVE;
        return pedir(params, 12000).then(function (j) { if (j.ok) avisarPestanas(); return cargar().then(function () { return j; }); })
          .catch(function () { return { ok: false, error: "red", mensaje: "Sin conexión con el servidor. Intenta de nuevo." }; });
      }
      var l = local(), j = enLocal(l);
      if (j.ok) { guardarLocal(l); aplicar(l, { origen: "local" }); avisarPestanas(); }
      return Promise.resolve(j);
    }
    function estado(clave, e) {
      return accionPanel({ a: "estado", c: clave, e: e }, function (l) {
        var r = l.reservas.filter(function (x) { return x.codigo === clave; })[0];
        if (r) { r.estado = e; if (e === "cancelada") r.canceladaPor = "negocio"; } else l.estados[clave] = e;
        return { ok: true };
      });
    }
    function agendar(d) {
      return accionPanel({ a: "agendar", d: d }, function (l) {
        K.usarDatos(l);
        var arm = K.armarReserva(Object.assign({}, d, { origen: "local" }));
        if (arm.ok) l.reservas.push(arm.reserva);
        return arm;
      });
    }
    function bloquear(d) {
      return accionPanel({ a: "bloquear", d: d }, function (l) {
        var x = { id: "B" + Date.now().toString(36), barbero: d.barbero, fecha: d.fecha, hora: d.hora, n: d.n || 1, motivo: d.motivo || "", creado: new Date().toISOString() };
        l.bloqueos.push(x); return { ok: true, bloqueo: x };
      });
    }
    function desbloquear(id) {
      return accionPanel({ a: "desbloquear", id: id }, function (l) { l.bloqueos = l.bloqueos.filter(function (x) { return x.id !== id; }); return { ok: true }; });
    }
    function reiniciar() {
      return accionPanel({ a: "reiniciar" }, function (l) { l.reservas = []; l.bloqueos = []; l.estados = {}; return { ok: true }; })
        .then(function (j) { if (j.ok) guardar("mias", []); return j; });
    }

    function vigilar(ms) {
      if (reloj) clearInterval(reloj);
      reloj = setInterval(function () { if (!document.hidden) cargar(); }, ms || 5000);
      document.addEventListener("visibilitychange", function () { if (!document.hidden) cargar(); });
    }

    window.addEventListener("storage", function (ev) {
      if (!ev.key || ev.key.indexOf(LS) !== 0) return;
      if (ev.key === LS + "aviso" || ev.key === LS + "local") cargar();
    });

    return {
      cargar: cargar, reservar: reservar, mias: mias, refrescarMias: refrescarMias, cancelar: cancelar,
      estado: estado, agendar: agendar, bloquear: bloquear, desbloquear: desbloquear, reiniciar: reiniciar,
      alCambiar: function (fn) { oyentes.push(fn); }, vigilar: vigilar,
      modo: function () { return modo; }, conClave: function () { return !!CLAVE; },
      leerCliente: function () { return leer("cliente", null); }, guardarCliente: function (c) { guardar("cliente", c); }
    };
  }

  raiz.DewanConexion = { crear: crear };
})(window);
