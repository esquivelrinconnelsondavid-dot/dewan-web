import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase, consultarConTimeout } from '../lib/supabase';
import { PEDIDOS_TABLE, MODO_SISTEMA, MODO_US, codigoPedido, esperandoPago } from '../lib/config';
import { marcarDatosOk, ultimoDatosOk } from '../lib/conexion';
import { startAlertLoop, stopAlertLoop, showPushNotification } from '../lib/notifications';
import { inicioDelDiaECisoUtc } from '../lib/formato';
import { esDeMiSucursal } from '../lib/sucursal';
import { listarPedidosUs, EVENTO_CAMBIO_US } from '../lib/pedidosUs';

const HOY = () => inicioDelDiaECisoUtc();

// [19-oct-2026] EE.UU. (SQL 051): sin permiso de lectura sobre pedidos_us no llega el realtime →
// el Panel EE.UU. pregunta cada 5 s (Ecuador sigue con realtime + respaldo cada 10 s).
const POLL_MS = MODO_US ? 5000 : 10000;

// Estados en los que el pedido aún le concierne al restaurante.
const ESTADOS_ABIERTOS = [
  'pendiente_restaurante',
  'preparando',
  'listo',
  'confirmado',
  'asignado',
  'aceptado',
  'en_camino_recogida',
  'en_camino_entrega',
  'en_camino',
  'recogido',
  'llegado',
];
const ESTADOS_EN_PROCESO = [
  'confirmado',
  'asignado',
  'aceptado',
  'en_camino_recogida',
  'en_camino_entrega',
  'en_camino',
  'recogido',
  'llegado',
];

// Si un pedido pendiente tiene menos de esto, lo consideramos "fresco" y disparamos
// alarma aunque venga de la carga inicial (caso: app cerrada cuando entró).
// 10 min (antes 2): tras un bache de red >2min el pedido aparecía EN SILENCIO
// por el poll de respaldo. Mientras siga sin aceptar debe sonar; a los 10 min
// la operadora ya lo tiene y startAlertLoop tiene su propio tope de 10 min.
const MS_FRESCO = 10 * 60 * 1000;

function esPendienteFresco(p) {
  if (!p || p.estado_pedido !== 'pendiente_restaurante') return false;
  if (p.restaurante_aceptado || p.restaurante_rechazado) return false;
  const creado = p.fecha_creacion ? new Date(p.fecha_creacion).getTime() : 0;
  if (!creado) return false;
  return Date.now() - creado < MS_FRESCO;
}

// Comparación tolerante: hay pedidos viejos que llegan sin `restaurante_id`
// y solo traen el nombre como texto libre en `restaurante`.
function perteneceAlRestaurante(p, restauranteId, restauranteNombre) {
  if (p.restaurante_id && p.restaurante_id === restauranteId) return true;
  if (!p.restaurante_id && p.restaurante && restauranteNombre) {
    return p.restaurante.trim().toLowerCase() === restauranteNombre.trim().toLowerCase();
  }
  return false;
}

export function usePedidosRestaurante(restaurante) {
  const [pedidos, setPedidos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const conocidosRef = useRef(new Set());
  // pedidos por transferencia que esperan el comprobante: suenan recién cuando llega la foto
  const esperandoRef = useRef(new Set());
  // EE.UU.: ids que se vieron en la última consulta (para apagar la alarma de un pedido que desaparece).
  const visiblesRef = useRef(new Set());

  const restauranteId = restaurante?.restaurante_id;
  const restauranteNombre = restaurante?.nombre;

  const cargar = useCallback(async () => {
    if (!restauranteId && !restauranteNombre) return;

    let data;
    let error;
    if (MODO_US) {
      // EE.UU.: la base solo devuelve los pedidos de ESTE local (valida la sesión del Panel).
      // Ventana de las últimas 12 h (no "desde hoy"): HOY() arma el día con la hora de Ecuador
      // (fecha de Nueva York + T05:00Z) y entre las 00:00 y la 01:00 de Nueva York (21:00–22:00 en
      // California) apunta al futuro → el tablero quedaba vacío y, sin realtime, un pedido nuevo no
      // sonaba. Con 12 h, un local que cierra tarde sigue viendo lo de antes de medianoche.
      const desde = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
      ({ data, error } = await listarPedidosUs({ desde, estados: ESTADOS_ABIERTOS }));
    } else {
      // Hacemos un OR sobre restaurante_id (futuro) y restaurante (legacy).
      // El SDK acepta el filtro `or` con sintaxis "campo.op.valor,otro.op.valor".
      const condiciones = [];
      if (restauranteId) condiciones.push(`restaurante_id.eq.${restauranteId}`);
      if (restauranteNombre) {
        // Escapamos comas en el nombre para no romper el OR.
        const safe = restauranteNombre.replace(/,/g, '\\,');
        condiciones.push(`restaurante.eq.${safe}`);
      }

      let query = supabase
        .from(PEDIDOS_TABLE)
        .select('*')
        .eq('intencion', 'pedido_comida')
        .gte('fecha_creacion', HOY())
        .in('estado_pedido', ESTADOS_ABIERTOS);

      if (condiciones.length > 0) {
        query = query.or(condiciones.join(','));
      }

      ({ data, error } = await consultarConTimeout(
        query.order('fecha_creacion', { ascending: false })
      ));
    }

    if (error) {
      console.error('[PEDIDOS] Error cargando:', error);
      setCargando(false);
      return;
    }

    // Locales con varias sucursales: esta PC solo ve (y suena con) los pedidos de la suya.
    const visibles = (data || []).filter(esDeMiSucursal);
    setPedidos(visibles);
    if (MODO_US) {
      // Sin realtime no llega el UPDATE que apagaba la alarma: si un pedido dejó de estar abierto
      // (cancelado, entregado…) y ya no viene en la lista, se apaga aquí.
      const ahora = new Set(visibles.map((p) => p.id));
      visiblesRef.current.forEach((id) => { if (!ahora.has(id)) stopAlertLoop(id); });
      visiblesRef.current = ahora;
    }
    marcarDatosOk(); // fetch OK → reinicia el watchdog/aviso de conexión
    // Para los pedidos que vienen en cargar(): los viejos los marcamos como
    // conocidos (no alarmar) pero los frescos (<2min) sí disparan alarma,
    // porque significa que entraron mientras la app estaba cerrada.
    visibles.forEach((p) => {
      // Si la alarma quedó sonando pero el pedido ya avanzó (lo aceptó la
      // operadora, o el UPDATE de realtime se perdió por socket zombi), apagarla.
      if (p.estado_pedido !== 'pendiente_restaurante' || p.restaurante_aceptado) {
        stopAlertLoop(p.id);
      }
      if (esperandoPago(p)) { conocidosRef.current.add(p.id); esperandoRef.current.add(p.id); return; }
      if (esperandoRef.current.has(p.id)) {
        // ya llegó el comprobante: ahora sí entra como pedido nuevo (suena aunque haya pasado rato)
        esperandoRef.current.delete(p.id);
        if (p.estado_pedido === 'pendiente_restaurante' && !p.restaurante_aceptado) {
          startAlertLoop(p.id, { title: `🔔 Pagado: pedido ${codigoPedido(p)}`, body: `Comprobante recibido — ${p.cliente_nombre || 'Cliente'}` });
        }
        return;
      }
      if (conocidosRef.current.has(p.id)) return;
      conocidosRef.current.add(p.id);
      if (esPendienteFresco(p)) {
        const monto = Number(p.monto_total) || 0;
        const cuerpo = monto > 0
          ? `$${monto.toFixed(2)} — ${p.cliente_nombre || 'Cliente'}`
          : (p.detalle_pedido || 'Pedido entrante').slice(0, 80);
        startAlertLoop(p.id, {
          title: `🔔 Nuevo pedido ${codigoPedido(p)}`,
          body: cuerpo,
        });
      }
    });
    setCargando(false);
  }, [restauranteId, restauranteNombre]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Realtime: nos suscribimos a todo `pedido_comida` y filtramos client-side
  // por restaurante. No es lo ideal a gran escala, pero el volumen actual lo
  // permite y evita la limitación de filtros simples del SDK realtime.
  useEffect(() => {
    if (!restauranteId && !restauranteNombre) return;

    let canalActual = null;
    let intentos = 0;
    let cancelado = false;
    let reintento = null;

    const crearCanal = () => {
      if (cancelado) return;
      clearTimeout(reintento);
      reintento = null;
      // EE.UU.: sin canal realtime (la llave pública ya no puede leer pedidos_us). Los avisos de abajo
      // (volver a primer plano, push, internet de vuelta) siguen recargando; el resto lo hace el poll de 5 s.
      if (MODO_US) return;
      const canal = supabase
      .channel(`pedidos-restaurante-${restauranteId || restauranteNombre}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: PEDIDOS_TABLE,
          filter: 'intencion=eq.pedido_comida',
        },
        (payload) => {
          const { eventType, new: nuevo, old: viejo } = payload;
          const ref = nuevo || viejo;
          if (!ref) return;
          if (!perteneceAlRestaurante(ref, restauranteId, restauranteNombre)) return;
          if (!esDeMiSucursal(ref)) return;

          if (eventType === 'INSERT') {
            // Solo agregamos si está en un estado abierto.
            if (!ESTADOS_ABIERTOS.includes(nuevo.estado_pedido)) return;
            setPedidos((prev) => {
              if (prev.find((p) => p.id === nuevo.id)) return prev;
              return [nuevo, ...prev];
            });
            if (!conocidosRef.current.has(nuevo.id)) {
              conocidosRef.current.add(nuevo.id);
              if (esperandoPago(nuevo)) esperandoRef.current.add(nuevo.id);
              else if (nuevo.estado_pedido === 'pendiente_restaurante') {
                const monto = Number(nuevo.monto_total) || 0;
                const cuerpo = monto > 0
                  ? `$${monto.toFixed(2)} — ${nuevo.cliente_nombre || 'Cliente'}`
                  : (nuevo.detalle_pedido || 'Pedido entrante').slice(0, 80);
                startAlertLoop(nuevo.id, {
                  title: `🔔 Nuevo pedido ${codigoPedido(nuevo)}`,
                  body: cuerpo,
                });
              }
            }
          }

          if (eventType === 'UPDATE') {
            // Si dejó de estar abierto, lo sacamos de la lista.
            if (!ESTADOS_ABIERTOS.includes(nuevo.estado_pedido)) {
              setPedidos((prev) => prev.filter((p) => p.id !== nuevo.id));
              stopAlertLoop(nuevo.id);
              return;
            }
            setPedidos((prev) => {
              const existe = prev.find((p) => p.id === nuevo.id);
              if (!existe) return [nuevo, ...prev];
              return prev.map((p) => (p.id === nuevo.id ? { ...p, ...nuevo } : p));
            });
            // Transferencia: llegó el comprobante → recién ahora suena como pedido nuevo.
            if (esperandoRef.current.has(nuevo.id) && !esperandoPago(nuevo)) {
              esperandoRef.current.delete(nuevo.id);
              if (nuevo.estado_pedido === 'pendiente_restaurante' && !nuevo.restaurante_aceptado) {
                startAlertLoop(nuevo.id, { title: `🔔 Pagado: pedido ${codigoPedido(nuevo)}`, body: `Comprobante recibido — ${nuevo.cliente_nombre || 'Cliente'}` });
              }
            }
            // Si lo acaban de aceptar, paramos la alarma.
            if (nuevo.restaurante_aceptado && !viejo?.restaurante_aceptado) {
              stopAlertLoop(nuevo.id);
            }
          }

          if (eventType === 'DELETE') {
            setPedidos((prev) => prev.filter((p) => p.id !== viejo.id));
            stopAlertLoop(viejo.id);
          }
        }
      )
      .subscribe((status) => {
        console.log('[REALTIME]', status);
        // Solo manda el canal vigente. Quitar un canal (removeChannel) dispara su «CLOSED»:
        // antes ese aviso creaba OTRO canal además del reintento → cada caída duplicaba
        // los canales (2, 4, 8…) y llenaba el realtime de Supabase (5-dic: 376 copias).
        if (cancelado || canal !== canalActual) return;
        if (status === 'CHANNEL_ERROR' || status === 'CLOSED' || status === 'TIMED_OUT') {
          intentos += 1;
          const delay = Math.min(30000, 1000 * Math.pow(2, intentos)); // 2,4,8,16,30s
          console.warn('[REALTIME] reintento en', delay, 'ms');
          canalActual = null;
          try { supabase.removeChannel(canal); } catch {}
          clearTimeout(reintento);
          reintento = setTimeout(() => crearCanal(), delay);
        } else if (status === 'SUBSCRIBED') {
          intentos = 0;
          // Recargar al reconectar para no perdernos eventos del gap
          cargar();
        }
      });
      canalActual = canal;
    };

    crearCanal();

    // Al abrir desde el push (cold start / background) o al volver a primer plano,
    // el WebSocket de realtime suele estar muerto/en backoff. Recreamos el canal y
    // recargamos para no operar sobre un socket zombi ni perder el INSERT del gap.
    let ocultoDesde = 0;
    const recrearYRecargar = () => {
      const viejo = canalActual;
      canalActual = null;
      try { viejo && supabase.removeChannel(viejo); } catch {}
      intentos = 0;
      crearCanal();
      cargar();
    };
    const onAbrirDesdePush = () => recrearYRecargar();
    const onVisible = () => {
      if (document.visibilityState === 'hidden') {
        ocultoDesde = Date.now();
        return;
      }
      if (document.visibilityState !== 'visible') return;
      // Si estuvo oculto mucho rato, primero intentamos la recuperación SUAVE
      // (recrear el canal + recargar). Antes acá se hacía una recarga DURA
      // siempre: como el local abre la app en cada pedido, eso significaba
      // recargar la página varias veces por hora, y cada recarga es una ventana
      // en la que el WebView puede quedarse en negro. Si este código corre es
      // porque el JS está vivo (o sea, NO es el WebView zombi — de eso ya se
      // encarga el watchdog nativo onRenderProcessGone/ping de MainActivity).
      // La recarga dura queda solo como último recurso: si a los 8s siguen sin
      // llegar datos frescos, ahí sí recargamos.
      if (ocultoDesde && Date.now() - ocultoDesde > 30000) {
        ocultoDesde = 0;
        recrearYRecargar();
        setTimeout(() => {
          if (document.visibilityState !== 'visible') return;
          // Mira el último dato real (no tiempoSinDatos, que en el celular se
          // reinicia al volver y acá siempre daría menos de 15 s).
          if (Date.now() - ultimoDatosOk() <= 15000) return; // ya entraron datos: todo bien
          let ult = 0;
          try { ult = Number(localStorage.getItem('dewan_ultima_recarga_auto') || 0); } catch {}
          if (Date.now() - ult < 90000) return;  // sin bucles de recarga
          try { localStorage.setItem('dewan_ultima_recarga_auto', String(Date.now())); } catch {}
          console.warn('[visibilidad] volvió sin datos frescos → recarga dura');
          window.location.reload();
        }, 8000);
        return;
      }
      ocultoDesde = 0;
      recrearYRecargar();
    };
    window.addEventListener('dewan:abrir-desde-push', onAbrirDesdePush);
    document.addEventListener('visibilitychange', onVisible);
    // El SO avisa cuando vuelve la conectividad (Wi-Fi reconectó, cable, etc.):
    // el WebSocket viejo quedó muerto, así que recreamos canal y recargamos.
    window.addEventListener('online', recrearYRecargar);

    return () => {
      cancelado = true;
      clearTimeout(reintento);
      window.removeEventListener('dewan:abrir-desde-push', onAbrirDesdePush);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', recrearYRecargar);
      try { canalActual && supabase.removeChannel(canalActual); } catch {}
    };
  }, [restauranteId, restauranteNombre, cargar]);

  // Respaldo: recargar cada 10s (antes 30s, gap muy grande para alarmas críticas).
  // EE.UU.: cada 5 s (es la única vía: no hay realtime).
  useEffect(() => {
    const id = setInterval(cargar, POLL_MS);
    return () => clearInterval(id);
  }, [cargar]);

  // EE.UU.: después de cada botón del Panel (aceptar, listo, salió…) se recarga al instante,
  // sin esperar al próximo poll.
  useEffect(() => {
    if (!MODO_US) return undefined;
    const onCambio = () => cargar();
    window.addEventListener(EVENTO_CAMBIO_US, onCambio);
    return () => window.removeEventListener(EVENTO_CAMBIO_US, onCambio);
  }, [cargar]);

  const entrantes = pedidos.filter((p) => p.estado_pedido === 'pendiente_restaurante');
  // SISTEMA: listo / en_camino siguen en la columna de cocina hasta que el local marca Entregado.
  // (a domicilio la moto DEWAN mueve el estado: asignado/en_camino/llegado… → sigue en la columna)
  const enPreparacion = pedidos.filter((p) => p.estado_pedido === 'preparando' ||
    (MODO_SISTEMA && p.estado_pedido !== 'pendiente_restaurante'));
  const enProceso = pedidos.filter((p) => !MODO_SISTEMA && ESTADOS_EN_PROCESO.includes(p.estado_pedido));

  // ── Tablero de 4 columnas (14-sep-2026), como iFood / Uber Eats Orders ──
  // Nuevos → En preparación → Listos (esperando moto o retiro) → Entregando (con la moto).
  const conMoto = (p) => !!(p.motorizado_id || p.nombre_moto);
  const esListo = (p) => {
    if (p.estado_pedido === 'listo') return true;
    // SISTEMA (2-oct-2026, Super Happy SH-20): el local tocó "Listo" pero la moto YA había aceptado y
    // aún no lo recoge (sigue `preparando`) → va a Listos ("esperando a la moto"). Antes se quedaba en
    // "En preparación" con el mismo botón y parecía que "Listo" no funcionaba.
    if (MODO_SISTEMA && p.estado_pedido === 'preparando' && p.fecha_listo) return true;
    // DEWAN: el local tocó "Listo" → sigue `preparando` hasta que una moto lo toma
    if (p.estado_pedido === 'preparando' && p.fecha_listo) return !conMoto(p);
    // DEWAN: la moto aún no lo tomó pero ya se lanzó (buscando motorizado)
    if (p.estado_pedido === 'confirmado' && !conMoto(p)) return true;
    return false;
  };
  const esEntregando = (p) => {
    // EE.UU. (14-oct-2026): con repartidor propio no hay moto con nombre; "salió" (en_camino / llegado) ya es Entregando.
    // Antes ese pedido no caía en ninguna columna y el local no podía marcarlo entregado.
    // Ecuador (3-nov-2026, SQL 076): igual para los locales con SU motorizado (envio_modo 'propio').
    const enCaminoUS = (MODO_US || p.envio_modo === 'propio') && (p.estado_pedido === 'en_camino' || p.estado_pedido === 'llegado');
    if (MODO_SISTEMA) return (conMoto(p) || enCaminoUS) && p.estado_pedido !== 'pendiente_restaurante' && p.estado_pedido !== 'preparando';
    return ESTADOS_EN_PROCESO.includes(p.estado_pedido) && !esListo(p);
  };
  const cocina = pedidos.filter((p) => p.estado_pedido === 'preparando' && !esListo(p));
  const listos = pedidos.filter((p) => p.estado_pedido !== 'pendiente_restaurante' && esListo(p) && !esEntregando(p));
  const entregando = pedidos.filter((p) => p.estado_pedido !== 'pendiente_restaurante' && esEntregando(p));

  return { entrantes, enPreparacion, enProceso, cocina, listos, entregando, cargando, recargar: cargar };
}
